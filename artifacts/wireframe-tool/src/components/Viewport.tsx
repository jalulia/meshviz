import { useEffect, useRef, useCallback, forwardRef, useImperativeHandle } from 'react';
import * as THREE from 'three';
import { STLLoader } from 'three/examples/jsm/loaders/STLLoader.js';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { useStore } from '@/lib/store';

export interface ViewportHandle {
  getCamera: () => THREE.Camera | null;
  getMesh: () => THREE.Mesh | null;
  getMeshMatrix: () => THREE.Matrix4;
  getGeometry: () => THREE.BufferGeometry | null;
  resetCamera: () => void;
  triggerExtract: () => void;
}

interface ViewportProps {
  onExtractRequest?: () => void;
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

const Viewport = forwardRef<ViewportHandle, ViewportProps>(({ onExtractRequest }, ref) => {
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

  const { composition, style } = useStore();

  const getActiveCamera = useCallback((): THREE.Camera => {
    return composition.projection === 'perspective'
      ? perspCamRef.current!
      : orthoCamRef.current!;
  }, [composition.projection]);

  useImperativeHandle(ref, () => ({
    getCamera: () => getActiveCamera(),
    getMesh: () => meshRef.current,
    getMeshMatrix: () => meshRef.current?.matrixWorld ?? new THREE.Matrix4(),
    getGeometry: () => geometryRef.current,
    resetCamera: () => {
      const preset = CAMERA_PRESETS[composition.cameraPreset] ?? CAMERA_PRESETS.isometric;
      const persp = perspCamRef.current!;
      const ortho = orthoCamRef.current!;
      persp.position.set(...preset.position);
      ortho.position.set(...preset.position);
      controlsRef.current?.target.set(...preset.target);
      controlsRef.current?.update();
    },
    triggerExtract: () => {
      onExtractRequest?.();
    },
  }));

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

  // Handle mesh background (clear color)
  useEffect(() => {
    if (rendererRef.current) {
      rendererRef.current.setClearColor(style.background === 'transparent' ? 0x000000 : parseInt(style.background.replace('#', '0x')), style.background === 'transparent' ? 0 : 1);
    }
  }, [style.background]);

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

    // Use MeshBasicMaterial — flat, unlit, no shading gradients, no Phong highlights.
    // Material color/opacity is managed by the update effect below; set neutral defaults here.
    const material = new THREE.MeshBasicMaterial({
      color: '#f0f0f0',
      side: THREE.FrontSide,
      transparent: true,
      opacity: 0.22,  // Visible enough to navigate, subdued enough to read as a diagram reference
    });

    const mesh = new THREE.Mesh(geometry, material);
    mesh.matrixAutoUpdate = true;
    scene.add(mesh);
    meshRef.current = mesh;
    geometryRef.current = geometry;

    // Apply current style immediately after load
    const currentStyle = useStore.getState().style;
    material.color.set(currentStyle.faceFill === 'solid' ? currentStyle.fillColor : '#f0f0f0');
    material.opacity = currentStyle.faceFill === 'solid' ? 0.85 : 0.22;

    useStore.getState().setMeshLoaded(true, name);
    onExtractRequest?.();
  }, [onExtractRequest]);

  // Expose loadMesh globally
  useEffect(() => {
    (window as unknown as { __loadMesh?: typeof loadMesh }).__loadMesh = loadMesh;
    return () => { delete (window as unknown as { __loadMesh?: typeof loadMesh }).__loadMesh; };
  }, [loadMesh]);

  // Update mesh material when fill style changes
  useEffect(() => {
    if (!meshRef.current) return;
    const mat = meshRef.current.material as THREE.MeshBasicMaterial;
    mat.color.set(style.faceFill === 'solid' ? style.fillColor : '#f0f0f0');
    mat.opacity = style.faceFill === 'solid' ? 0.85 : 0.22;
    mat.needsUpdate = true;
  }, [style.faceFill, style.fillColor]);

  return (
    <div ref={containerRef} className="w-full h-full relative">
      <canvas ref={canvasRef} className="w-full h-full" />
    </div>
  );
});

Viewport.displayName = 'Viewport';
export default Viewport;
