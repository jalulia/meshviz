import * as THREE from 'three';
import { extractEdges, projectEdge } from './edgeExtraction';
import type { StyleSettings, ExportSettings, Edge } from './types';

export function getCanvasDimensions(
  aspectRatio: string,
  customWidth: number,
  customHeight: number,
  baseSize = 800
): { width: number; height: number } {
  switch (aspectRatio) {
    case '1:1': return { width: baseSize, height: baseSize };
    case '4:3': return { width: baseSize, height: Math.round(baseSize * 3 / 4) };
    case '3:2': return { width: baseSize, height: Math.round(baseSize * 2 / 3) };
    case '16:9': return { width: baseSize, height: Math.round(baseSize * 9 / 16) };
    case 'custom': return { width: customWidth, height: customHeight };
    default: return { width: baseSize, height: baseSize };
  }
}

export async function exportToPng(
  geometry: THREE.BufferGeometry,
  camera: THREE.Camera,
  meshMatrix: THREE.Matrix4,
  style: StyleSettings,
  exportSettings: ExportSettings,
  aspectRatio: string,
  customWidth: number,
  customHeight: number
): Promise<void> {
  const base = getCanvasDimensions(aspectRatio, customWidth, customHeight, 800);
  const scale = exportSettings.resolution;
  const w = base.width * scale;
  const h = base.height * scale;
  const margin = exportSettings.margin * scale;

  const svgStr = buildSVG(geometry, camera, meshMatrix, style, w, h, margin, exportSettings.transparentBackground);
  const svgBlob = new Blob([svgStr], { type: 'image/svg+xml' });
  const svgUrl = URL.createObjectURL(svgBlob);

  const img = new Image();
  img.src = svgUrl;

  await new Promise<void>((resolve, reject) => {
    img.onload = () => resolve();
    img.onerror = reject;
  });

  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d')!;

  if (!exportSettings.transparentBackground) {
    ctx.fillStyle = style.background;
    ctx.fillRect(0, 0, w, h);
  }

  ctx.drawImage(img, 0, 0, w, h);
  URL.revokeObjectURL(svgUrl);

  const link = document.createElement('a');
  link.download = `wireframe-${Date.now()}.png`;
  link.href = canvas.toDataURL('image/png');
  link.click();
}

export function buildSVG(
  geometry: THREE.BufferGeometry,
  camera: THREE.Camera,
  meshMatrix: THREE.Matrix4,
  style: StyleSettings,
  width: number,
  height: number,
  margin: number,
  transparent: boolean
): string {
  const contentW = width - margin * 2;
  const contentH = height - margin * 2;

  const edges = extractEdges(geometry, camera, style.smoothAngleThreshold, meshMatrix);

  // Filter by type visibility
  const visibleEdges = edges.filter((e) => {
    if (e.type === 'silhouette' && !style.showSilhouetteEdges) return false;
    if (e.type === 'feature' && !style.showFeatureEdges) return false;
    return true;
  });

  // Project all edges
  const projected = visibleEdges.map((e) =>
    projectEdge(e, camera, meshMatrix, contentW, contentH)
  );

  // Scale line widths proportionally
  const baseScale = width / 800;
  const silhouetteW = style.silhouetteWeight * baseScale;
  const featureW = style.featureWeight * baseScale;

  const bgRect = transparent
    ? ''
    : `<rect width="${width}" height="${height}" fill="${style.background}"/>`;

  // Face fill (solid color polygon approximation via background rect if fill is solid)
  const fillRect =
    style.faceFill === 'solid'
      ? `<rect x="${margin}" y="${margin}" width="${contentW}" height="${contentH}" fill="${style.fillColor}" opacity="0.6"/>`
      : '';

  // Group silhouette edges
  const silhouetteLines = visibleEdges
    .map((e, i) => {
      if (e.type !== 'silhouette') return '';
      const p = projected[i];
      return `<line x1="${(p.x1 + margin).toFixed(2)}" y1="${(p.y1 + margin).toFixed(2)}" x2="${(p.x2 + margin).toFixed(2)}" y2="${(p.y2 + margin).toFixed(2)}"/>`;
    })
    .filter(Boolean)
    .join('\n    ');

  // Group feature edges
  const featureLines = visibleEdges
    .map((e, i) => {
      if (e.type !== 'feature') return '';
      const p = projected[i];
      return `<line x1="${(p.x1 + margin).toFixed(2)}" y1="${(p.y1 + margin).toFixed(2)}" x2="${(p.x2 + margin).toFixed(2)}" y2="${(p.y2 + margin).toFixed(2)}"/>`;
    })
    .filter(Boolean)
    .join('\n    ');

  return `<?xml version="1.0" encoding="UTF-8"?>
<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}">
  ${bgRect}
  ${fillRect}
  <g id="silhouette" stroke="${style.strokeColor}" stroke-width="${silhouetteW.toFixed(2)}" stroke-linecap="round" fill="none">
    ${silhouetteLines}
  </g>
  <g id="feature" stroke="${style.strokeColor}" stroke-width="${featureW.toFixed(2)}" stroke-linecap="round" fill="none">
    ${featureLines}
  </g>
</svg>`;
}

export function exportToSVG(
  geometry: THREE.BufferGeometry,
  camera: THREE.Camera,
  meshMatrix: THREE.Matrix4,
  style: StyleSettings,
  exportSettings: ExportSettings,
  aspectRatio: string,
  customWidth: number,
  customHeight: number
): void {
  const { width, height } = getCanvasDimensions(aspectRatio, customWidth, customHeight, 800);
  const margin = exportSettings.margin;
  const svgStr = buildSVG(geometry, camera, meshMatrix, style, width, height, margin, exportSettings.transparentBackground);

  const blob = new Blob([svgStr], { type: 'image/svg+xml' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.download = `wireframe-${Date.now()}.svg`;
  link.href = url;
  link.click();
  URL.revokeObjectURL(url);
}

export function copySVGToClipboard(
  geometry: THREE.BufferGeometry,
  camera: THREE.Camera,
  meshMatrix: THREE.Matrix4,
  style: StyleSettings,
  exportSettings: ExportSettings,
  aspectRatio: string,
  customWidth: number,
  customHeight: number
): Promise<void> {
  const { width, height } = getCanvasDimensions(aspectRatio, customWidth, customHeight, 800);
  const margin = exportSettings.margin;
  const svgStr = buildSVG(geometry, camera, meshMatrix, style, width, height, margin, exportSettings.transparentBackground);
  return navigator.clipboard.writeText(svgStr);
}
