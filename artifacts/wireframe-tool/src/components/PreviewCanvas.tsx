import { useEffect, useRef, useCallback } from 'react';
import * as THREE from 'three';
import { extractEdges, projectEdge } from '@/lib/edgeExtraction';
import { useStore } from '@/lib/store';
import { getCanvasDimensions } from '@/lib/exportUtils';

interface PreviewCanvasProps {
  geometry: THREE.BufferGeometry | null;
  camera: THREE.Camera | null;
  meshMatrix: THREE.Matrix4;
}

function projectVertex(
  position: THREE.BufferAttribute | THREE.InterleavedBufferAttribute,
  index: number,
  meshMatrix: THREE.Matrix4,
  camera: THREE.Camera,
  width: number,
  height: number
): { x: number; y: number } {
  const v = new THREE.Vector4(
    position.getX(index),
    position.getY(index),
    position.getZ(index),
    1
  );
  v.applyMatrix4(meshMatrix);
  v.applyMatrix4(camera.matrixWorldInverse);
  v.applyMatrix4(
    (camera as THREE.PerspectiveCamera | THREE.OrthographicCamera).projectionMatrix
  );
  return {
    x: ((v.x / v.w + 1) / 2) * width,
    y: ((-v.y / v.w + 1) / 2) * height,
  };
}

export default function PreviewCanvas({ geometry, camera, meshMatrix }: PreviewCanvasProps) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const { style, composition } = useStore();

  const render = useCallback(() => {
    const canvas = canvasRef.current;
    if (!canvas || !geometry || !camera) return;

    const { width, height } = getCanvasDimensions(
      composition.aspectRatio,
      composition.customWidth,
      composition.customHeight,
      canvas.offsetWidth || 600
    );

    const dpr = window.devicePixelRatio;
    const displayW = canvas.offsetWidth;
    const displayH = canvas.offsetHeight;

    canvas.width = displayW * dpr;
    canvas.height = displayH * dpr;
    canvas.style.width = `${displayW}px`;
    canvas.style.height = `${displayH}px`;

    const ctx = canvas.getContext('2d')!;
    ctx.scale(dpr, dpr);

    // Background — full display
    ctx.fillStyle = style.background;
    ctx.fillRect(0, 0, displayW, displayH);

    // Fit the diagram frame within the display area
    const fitScale = Math.min(displayW / width, displayH / height);
    const offsetX = (displayW - width * fitScale) / 2;
    const offsetY = (displayH - height * fitScale) / 2;

    ctx.save();
    ctx.translate(offsetX, offsetY);
    ctx.scale(fitScale, fitScale);

    // --- Pass 1: Face fill (project actual triangles, not a rectangle) ---
    if (style.faceFill === 'solid') {
      const position = geometry.getAttribute('position');
      const faceCount = position.count / 3;
      ctx.fillStyle = style.fillColor;
      ctx.beginPath();

      for (let f = 0; f < faceCount; f++) {
        const a = projectVertex(position, f * 3,     meshMatrix, camera, width, height);
        const b = projectVertex(position, f * 3 + 1, meshMatrix, camera, width, height);
        const c = projectVertex(position, f * 3 + 2, meshMatrix, camera, width, height);
        // Backface cull: skip faces with negative area (facing away)
        const cross = (b.x - a.x) * (c.y - a.y) - (b.y - a.y) * (c.x - a.x);
        if (cross >= 0) continue;
        ctx.moveTo(a.x, a.y);
        ctx.lineTo(b.x, b.y);
        ctx.lineTo(c.x, c.y);
        ctx.closePath();
      }
      ctx.fill('nonzero');
    }

    // --- Pass 2: Extract edges ---
    const edges = extractEdges(geometry, camera, style.smoothAngleThreshold, meshMatrix);

    // Draw feature edges first (lighter, underneath silhouette)
    if (style.showFeatureEdges) {
      ctx.strokeStyle = style.strokeColor;
      ctx.lineWidth = style.featureWeight;
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';
      ctx.globalAlpha = 0.8;
      ctx.beginPath();
      for (const edge of edges) {
        if (edge.type !== 'feature') continue;
        const p = projectEdge(edge, camera, meshMatrix, width, height);
        ctx.moveTo(p.x1, p.y1);
        ctx.lineTo(p.x2, p.y2);
      }
      ctx.stroke();
      ctx.globalAlpha = 1.0;
    }

    // Draw silhouette edges on top (heavier, full opacity)
    if (style.showSilhouetteEdges) {
      ctx.strokeStyle = style.strokeColor;
      ctx.lineWidth = style.silhouetteWeight;
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';
      ctx.beginPath();
      for (const edge of edges) {
        if (edge.type !== 'silhouette') continue;
        const p = projectEdge(edge, camera, meshMatrix, width, height);
        ctx.moveTo(p.x1, p.y1);
        ctx.lineTo(p.x2, p.y2);
      }
      ctx.stroke();
    }

    ctx.restore();

    // Draw thin frame around diagram area
    ctx.strokeStyle = 'rgba(0,0,0,0.06)';
    ctx.lineWidth = 1;
    ctx.strokeRect(offsetX, offsetY, width * fitScale, height * fitScale);

  }, [geometry, camera, meshMatrix, style, composition]);

  useEffect(() => {
    render();
  }, [render]);

  return (
    <canvas
      ref={canvasRef}
      className="w-full h-full"
    />
  );
}
