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

    // Background
    ctx.fillStyle = style.background;
    ctx.fillRect(0, 0, displayW, displayH);

    if (!geometry || !camera) return;

    // Scale to fit canvas display area
    const scaleX = displayW / width;
    const scaleY = displayH / height;
    const scale = Math.min(scaleX, scaleY);
    const offsetX = (displayW - width * scale) / 2;
    const offsetY = (displayH - height * scale) / 2;

    ctx.save();
    ctx.translate(offsetX, offsetY);
    ctx.scale(scale, scale);

    // Fill
    if (style.faceFill === 'solid') {
      ctx.fillStyle = style.fillColor;
      // We don't have per-face depth here, so render a rough fill hint
      // The real SVG will be accurate; this is a preview
      ctx.fillRect(0, 0, width, height);
    }

    // Extract edges
    const edges = extractEdges(geometry, camera, style.smoothAngleThreshold, meshMatrix);

    // Draw edges
    const silhouetteW = style.silhouetteWeight;
    const featureW = style.featureWeight;

    for (const edge of edges) {
      if (edge.type === 'silhouette' && !style.showSilhouetteEdges) continue;
      if (edge.type === 'feature' && !style.showFeatureEdges) continue;

      const p = projectEdge(edge, camera, meshMatrix, width, height);

      ctx.beginPath();
      ctx.moveTo(p.x1, p.y1);
      ctx.lineTo(p.x2, p.y2);
      ctx.strokeStyle = style.strokeColor;
      ctx.lineWidth = edge.type === 'silhouette' ? silhouetteW : featureW;
      ctx.lineCap = 'round';
      ctx.stroke();
    }

    ctx.restore();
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
