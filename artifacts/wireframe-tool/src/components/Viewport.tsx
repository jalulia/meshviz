import { useEffect, useRef, useCallback, forwardRef, useImperativeHandle } from 'react';
import * as THREE from 'three';
import { STLLoader } from 'three/examples/jsm/loaders/STLLoader.js';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { useStore } from '@/lib/store';
import type { Edge } from '@/lib/types';

export interface ViewportDebugInfo {
  meshLoaded: boolean;
  triangleCount: number;
  bboxSize: string;
  cameraDistance: number;
  meshOpacity: number;
  meshVisible: boolean;
  meshColor: string;
}

export interface ViewportHandle {
  getCamera: () => THREE.Camera | null;
  getMesh: () => THREE.Mesh | null;
  getMeshMatrix: () => THREE.Matrix4;
  getGeometry: () => THREE.BufferGeometry | null;
  resetCamera: () => void;
  frameMesh: () => void;
  triggerExtract: () => void;
  getDebugInfo: () => ViewportDebugInfo;
  updateEdgeLines: (edges: Edge[], debugMode: boolean) => void;
  clearEdgeLines: () => void;
}

interface ViewportProps {
  onExtractRequest?: () => void;
  onDebugInfo?: (info: ViewportDebugInfo) => void;
}

const CAMERA_PRESETS: Record<string, { position: [number, number, number]; target: [number, number, number] }> = {
  isometric: {
    position: [1.5, 1.5, 1.5],
    target: [0, 0, 0],
  },
  front: { position: [0, 0, 3], target: [0, 0, 0] },
  side: { position: [3, 0, 0], target: [0, 0, 0] },
  top: { position: [0, 3, 0], target: [0, 0, 0] },
};

const Viewport = forwardRef<ViewportHandle, ViewportProps>(({ onExtractRequest, onDebugInfo }, ref) => {
  const containerRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const rendererRef = useRef<THREE.WebGLRenderer | null>(null);
  const sceneRef = useRef<THREE.Scene | null>(null);
  const perspCamRef = useRef<THREE.PerspectiveCamera | null>(null);
  const orthoCamRef = useRef<THREE.OrthographicCamera | null>(null);
  const controlsRef = useRef<OrbitControls | null>(null);
  const meshRef = useRef<THREE.Mesh | null>(null);
  const gridRef = useRef<THREE.GridHelper | null>(null);
  const animFrameRef = useRef<number | null>(null);
  const geometryRef = useRef<THREE.BufferGeometry | null>(null);
  const edgeLinesGroupRef = useRef<THREE.Group | null>(null);

  const { composition, style } = useStore();

  const getActiveCamera = useCallback((): THREE.Camera => {
    return composition.projection === 'perspective'
      ? perspCamRef.current!
      : orthoCamRef.current!;
  }, [composition.projection]);

  const clearEdgeLinesImpl = useCallback(() => {
    if (!sceneRef.current) return;
    if (edgeLinesGroupRef.current) {
      sceneRef.current.remove(edgeLinesGroupRef.current);
      edgeLinesGroupRef.current.traverse((obj) => {
        if (obj instanceof THREE.LineSegments) {
          obj.geometry.dispose();
          (obj.material as THREE.LineBasicMaterial).dispose();
        }
      });
      edgeLinesGroupRef.current = null;
    }
  }, []);

  const updateEdgeLinesImpl = useCallback((edges: Edge[], debugMode: boolean) => {
    if (!sceneRef.current) return;
    clearEdgeLinesImpl();

    const currentStyle = useStore.getState().style;
    const group = new THREE.Group();

    const silEdges = edges.filter(e => e.type === 'silhouette');
    const featEdges = edges.filter(e => e.type === 'feature');

    // Silhouette lines
    if (currentStyle.showSilhouetteEdges && silEdges.length > 0) {
      const pts: number[] = [];
      for (const e of silEdges) { pts.push(...e.start, ...e.end); }
      const geo = new THREE.BufferGeometry();
      geo.setAttribute('position', new THREE.Float32BufferAttribute(pts, 3));
      const mat = new THREE.LineBasicMaterial({
        color: debugMode ? '#ff2222' : currentStyle.strokeColor,
        linewidth: 1, // WebGL only supports linewidth=1 on most GPUs
      });
      const lines = new THREE.LineSegments(geo, mat);
      lines.name = 'silhouette';
      group.add(lines);
    }

    // Feature lines
    if (currentStyle.showFeatureEdges && featEdges.length > 0) {
      const pts: number[] = [];
      for (const e of featEdges) { pts.push(...e.start, ...e.end); }
      const geo = new THREE.BufferGeometry();
      geo.setAttribute('position', new THREE.Float32BufferAttribute(pts, 3));
      const mat = new THREE.LineBasicMaterial({
        color: debugMode ? '#2255ff' : currentStyle.strokeColor,
        linewidth: 1,
      });
      const lines = new THREE.LineSegments(geo, mat);
      lines.name = 'feature';
      group.add(lines);
    }

    sceneRef.current.add(group);
    edgeLinesGroupRef.current = group;

    console.log('[Viewport] Edge lines updated in 3D scene:', {
      silhouette: silEdges.length,
      feature: featEdges.length,
      debugMode,
      groupChildren: group.children.length,
    });
  }, [clearEdgeLinesImpl]);

  const frameMeshImpl = useCallback(() => {
    if (!perspCamRef.current || !orthoCamRef.current || !controlsRef.current) return;
    const preset = CAMERA_PRESETS[composition.cameraPreset] ?? CAMERA_PRESETS.isometric;
    perspCamRef.current.position.set(...preset.position);
    orthoCamRef.current.position.set(...preset.position);
    controlsRef.current.target.set(0, 0, 0);
    controlsRef.current.update();
  }, [composition.cameraPreset]);

  const getDebugInfoImpl = useCallback((): ViewportDebugInfo => {
    const geo = geometryRef.current;
    const mesh = meshRef.current;
    const cam = perspCamRef.current;
    const mat = mesh?.material as THREE.MeshBasicMaterial | undefined;
    return {
      meshLoaded: !!mesh,
      triangleCount: geo ? geo.getAttribute('position').count / 3 : 0,
      bboxSize: geo?.boundingBox
        ? `${geo.boundingBox.max.x.toFixed(2)}×${geo.boundingBox.max.y.toFixed(2)}×${geo.boundingBox.max.z.toFixed(2)}`
        : 'none',
      cameraDistance: cam ? cam.position.length() : 0,
      meshOpacity: mat?.opacity ?? 0,
      meshVisible: mesh?.visible ?? false,
      meshColor: `#${mat?.color.getHexString() ?? '000000'}`,
    };
  }, []);

  useImperativeHandle(ref, () => ({
    getCamera: () => getActiveCamera(),
    getMesh: () => meshRef.current,
    getMeshMatrix: () => meshRef.current?.matrixWorld ?? new THREE.Matrix4(),
    getGeometry: () => geometryRef.current,
    resetCamera: frameMeshImpl,
    frameMesh: frameMeshImpl,
    triggerExtract: () => onExtractRequest?.(),
    getDebugInfo: getDebugInfoImpl,
    updateEdgeLines: updateEdgeLinesImpl,
    clearEdgeLines: clearEdgeLinesImpl,
  }), [frameMeshImpl, getDebugInfoImpl, getActiveCamera, onExtractRequest, updateEdgeLinesImpl, clearEdgeLinesImpl]);

  // Setup scene once
  useEffect(() => {
    if (!canvasRef.current) return;

    const canvas = canvasRef.current;
    const w = canvas.clientWidth || 800;
    const h = canvas.clientHeight || 800;

    // Check WebGL availability before creating renderer
    const testCanvas = document.createElement('canvas');
    const testCtx = testCanvas.getContext('webgl2') || testCanvas.getContext('webgl');
    if (!testCtx) {
      return; // WebGL not available (headless environment)
    }

    let renderer: THREE.WebGLRenderer;
    try {
      renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true });
    } catch {
      return;
    }
    renderer.setPixelRatio(window.devicePixelRatio);
    renderer.setSize(w, h, false);
    // Fixed viewport background — neutral gray, NOT the diagram output color.
    // The diagram background (style.background) is for the 2D canvas export only.
    renderer.setClearColor(0xeeeeee, 1);
    rendererRef.current = renderer;

    const scene = new THREE.Scene();
    sceneRef.current = scene;

    // Perspective camera
    const persp = new THREE.PerspectiveCamera(45, w / h, 0.01, 1000);
    persp.position.set(1.5, 1.5, 1.5);
    perspCamRef.current = persp;

    // Orthographic camera
    const ortho = new THREE.OrthographicCamera(-2, 2, 2, -2, 0.01, 1000);
    ortho.position.set(1.5, 1.5, 1.5);
    orthoCamRef.current = ortho;

    // Lights
    const ambient = new THREE.AmbientLight(0xffffff, 0.8);
    scene.add(ambient);
    const dir = new THREE.DirectionalLight(0xffffff, 0.6);
    dir.position.set(5, 8, 5);
    scene.add(dir);

    // Grid
    const grid = new THREE.GridHelper(4, 20, 0xcccccc, 0xe0e0e0);
    grid.position.y = -0.5;
    scene.add(grid);
    gridRef.current = grid;

    // Controls
    const controls = new OrbitControls(persp, canvas);
    controls.enableDamping = true;
    controls.dampingFactor = 0.08;
    controls.addEventListener('change', () => {
      // Sync ortho cam position to persp cam for switching
      ortho.position.copy(persp.position);
      ortho.quaternion.copy(persp.quaternion);
    });
    controlsRef.current = controls;

    // Animate
    const animate = () => {
      animFrameRef.current = requestAnimationFrame(animate);
      controls.update();
      const cam = composition.projection === 'perspective' ? persp : ortho;
      renderer.render(scene, cam);
    };
    animate();

    return () => {
      if (animFrameRef.current) cancelAnimationFrame(animFrameRef.current);
      controls.dispose();
      renderer.dispose();
    };
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  // Handle projection change
  useEffect(() => {
    if (!controlsRef.current || !perspCamRef.current || !orthoCamRef.current || !rendererRef.current) return;
    const persp = perspCamRef.current;
    const ortho = orthoCamRef.current;

    if (composition.projection === 'orthographic') {
      ortho.position.copy(persp.position);
      ortho.quaternion.copy(persp.quaternion);
      controlsRef.current.object = ortho;
    } else {
      persp.position.copy(ortho.position);
      persp.quaternion.copy(ortho.quaternion);
      controlsRef.current.object = persp;
    }
    controlsRef.current.update();
  }, [composition.projection]);

  // Handle camera preset change
  useEffect(() => {
    if (composition.locked) return;
    if (!perspCamRef.current || !orthoCamRef.current || !controlsRef.current) return;
    const preset = CAMERA_PRESETS[composition.cameraPreset];
    if (!preset) return;

    const persp = perspCamRef.current;
    const ortho = orthoCamRef.current;
    const controls = controlsRef.current;

    persp.position.set(...preset.position);
    ortho.position.set(...preset.position);
    controls.target.set(...preset.target);
    controls.update();

    // Re-enable controls if preset is custom
    controls.enabled = composition.cameraPreset === 'custom' || !composition.locked;
  }, [composition.cameraPreset, composition.locked]);

  // Lock/unlock controls
  useEffect(() => {
    if (controlsRef.current) {
      controlsRef.current.enabled = !composition.locked;
    }
  }, [composition.locked]);

  // Show/hide grid
  useEffect(() => {
    if (gridRef.current) {
      gridRef.current.visible = composition.showGrid;
    }
  }, [composition.showGrid]);

  // The 3D viewport has its own fixed neutral background — NOT the diagram output background.
  // style.background is for the 2D diagram export only; tying the viewport to it makes
  // the mesh invisible when the diagram background is white (mesh at 22% opacity = invisible).
  // The viewport background is always a neutral gray so the mesh reads clearly at any fill setting.
  // (No useEffect needed — clear color is set once at renderer init below.)

  // Handle resize
  useEffect(() => {
    const container = containerRef.current;
    if (!container) return;

    const observer = new ResizeObserver(() => {
      const renderer = rendererRef.current;
      if (!renderer || !perspCamRef.current || !orthoCamRef.current) return;
      const w = container.clientWidth;
      const h = container.clientHeight;
      renderer.setSize(w, h, false);
      perspCamRef.current.aspect = w / h;
      perspCamRef.current.updateProjectionMatrix();

      const aspect = w / h;
      const s = 2;
      orthoCamRef.current.left = -s * aspect;
      orthoCamRef.current.right = s * aspect;
      orthoCamRef.current.top = s;
      orthoCamRef.current.bottom = -s;
      orthoCamRef.current.updateProjectionMatrix();
    });
    observer.observe(container);
    return () => observer.disconnect();
  }, []);

  const loadMesh = useCallback((buffer: ArrayBuffer, name: string) => {
    const scene = sceneRef.current!;

    // Remove existing mesh
    if (meshRef.current) {
      scene.remove(meshRef.current);
      meshRef.current.geometry.dispose();
      meshRef.current = null;
    }

    const loader = new STLLoader();
    let geometry = loader.parse(buffer);

    // Center and normalize
    geometry.computeBoundingBox();
    const bbox = geometry.boundingBox!;
    const center = new THREE.Vector3();
    bbox.getCenter(center);
    geometry.translate(-center.x, -center.y, -center.z);

    const size = new THREE.Vector3();
    bbox.getSize(size);
    const maxDim = Math.max(size.x, size.y, size.z);
    geometry.scale(1 / maxDim, 1 / maxDim, 1 / maxDim);

    // Non-indexed geometry for edge extraction
    if (geometry.index) {
      geometry = geometry.toNonIndexed();
    }
    geometry.computeVertexNormals();

    // FIX: Use a contrasting mid-gray (#777777) for the no-fill viewport reference mesh.
    // The old color (#f0f0f0 at 22% opacity over #eeeeee viewport bg) was effectively invisible.
    // At #777777 / 35% opacity over the #eeeeee viewport, the shape reads clearly.
    const currentStyle = useStore.getState().style;
    const isSolid = currentStyle.faceFill === 'solid';
    const material = new THREE.MeshBasicMaterial({
      color: isSolid ? currentStyle.fillColor : '#777777',
      side: THREE.FrontSide,
      transparent: true,
      opacity: isSolid ? 0.85 : 0.35,
    });

    const mesh = new THREE.Mesh(geometry, material);
    mesh.matrixAutoUpdate = true;
    scene.add(mesh);
    meshRef.current = mesh;
    geometryRef.current = geometry;

    // Auto-frame: reset camera to see the loaded mesh.
    // The mesh is always normalized to ~1 unit max dimension centered at origin,
    // so the isometric preset at [1.5, 1.5, 1.5] will always frame it.
    if (perspCamRef.current && orthoCamRef.current && controlsRef.current) {
      const preset = CAMERA_PRESETS[useStore.getState().composition.cameraPreset] ?? CAMERA_PRESETS.isometric;
      perspCamRef.current.position.set(...preset.position);
      orthoCamRef.current.position.set(...preset.position);
      controlsRef.current.target.set(0, 0, 0);
      controlsRef.current.update();
    }

    // Log debug info to console for observability
    geometry.computeBoundingBox();
    const bb = geometry.boundingBox!;
    const bbSize = new THREE.Vector3();
    bb.getSize(bbSize);
    console.log('[Viewport] Mesh loaded:', {
      name,
      triangles: geometry.getAttribute('position').count / 3,
      bboxSize: `${bbSize.x.toFixed(3)} × ${bbSize.y.toFixed(3)} × ${bbSize.z.toFixed(3)}`,
      materialColor: material.color.getHexString(),
      materialOpacity: material.opacity,
      cameraPosition: perspCamRef.current?.position.toArray().map(v => v.toFixed(2)),
    });

    useStore.getState().setMeshLoaded(true, name);
    onExtractRequest?.();
  }, [onExtractRequest]);

  // Expose loadMesh globally
  useEffect(() => {
    (window as unknown as { __loadMesh?: typeof loadMesh }).__loadMesh = loadMesh;
    return () => { delete (window as unknown as { __loadMesh?: typeof loadMesh }).__loadMesh; };
  }, [loadMesh]);

  // Update mesh material when fill style changes.
  // When fill='none', use contrasting mid-gray (#777777 at 35%) — NOT near-white which is invisible.
  useEffect(() => {
    if (!meshRef.current) return;
    const mat = meshRef.current.material as THREE.MeshBasicMaterial;
    if (style.faceFill === 'solid') {
      mat.color.set(style.fillColor);
      mat.opacity = 0.85;
    } else {
      mat.color.set('#777777');
      mat.opacity = 0.35;
    }
    mat.needsUpdate = true;
    console.log('[Viewport] Material updated:', { faceFill: style.faceFill, opacity: mat.opacity, color: mat.color.getHexString() });
  }, [style.faceFill, style.fillColor]);

  // Report debug info periodically via callback
  useEffect(() => {
    if (!onDebugInfo) return;
    const interval = setInterval(() => {
      onDebugInfo(getDebugInfoImpl());
    }, 500);
    return () => clearInterval(interval);
  }, [onDebugInfo, getDebugInfoImpl]);

  return (
    <div ref={containerRef} className="w-full h-full relative">
      <canvas ref={canvasRef} className="w-full h-full" />
    </div>
  );
});

Viewport.displayName = 'Viewport';
export default Viewport;
