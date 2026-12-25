(function attachMapGestures(globalScope) {
  "use strict";

  function pointerDistance(points) {
    if (!Array.isArray(points) || points.length < 2) return 0;
    return Math.hypot(points[0].x - points[1].x, points[0].y - points[1].y);
  }

  function pointerMidpoint(points) {
    if (!Array.isArray(points) || points.length < 2) return null;
    return {
      x: (points[0].x + points[1].x) / 2,
      y: (points[0].y + points[1].y) / 2,
    };
  }

  function panTransform({ view, previousPointer, currentPointer }) {
    const x = Number(view?.x);
    const y = Number(view?.y);
    const previousX = Number(previousPointer?.x);
    const previousY = Number(previousPointer?.y);
    const currentX = Number(currentPointer?.x);
    const currentY = Number(currentPointer?.y);
    if (![x, y, previousX, previousY, currentX, currentY].every(Number.isFinite)) return null;
    return {
      x: x + currentX - previousX,
      y: y + currentY - previousY,
    };
  }

  function pinchTransform({ view, previousAnchor, currentAnchor, scaleFactor, minScale, maxScale }) {
    const oldScale = Number(view?.scale);
    const factor = Number(scaleFactor);
    if (
      !Number.isFinite(oldScale)
      || oldScale <= 0
      || !Number.isFinite(factor)
      || factor <= 0
      || !previousAnchor
      || !currentAnchor
    ) return null;

    const minimum = Number.isFinite(Number(minScale)) ? Number(minScale) : 0;
    const maximum = Number.isFinite(Number(maxScale)) ? Number(maxScale) : Number.POSITIVE_INFINITY;
    const nextScale = Math.max(minimum, Math.min(maximum, oldScale * factor));
    const worldX = (previousAnchor.x - Number(view.x || 0)) / oldScale;
    const worldY = (previousAnchor.y - Number(view.y || 0)) / oldScale;
    return {
      scale: nextScale,
      x: currentAnchor.x - worldX * nextScale,
      y: currentAnchor.y - worldY * nextScale,
    };
  }

  // Střed plochy zůstává uvnitř oblohy, takže se mapa nedá odtáhnout pryč.
  function clampView({ view, size, world }) {
    const clampAxis = (offset, length, worldLength) =>
      Math.max(length / 2 - worldLength * view.scale, Math.min(length / 2, offset));
    return {
      x: clampAxis(view.x, size.width, world.width),
      y: clampAxis(view.y, size.height, world.height),
    };
  }

  // Přiblížení odpovídá délce posunu, takže jemný touchpad nepřibližuje stejně prudce jako kolečko myši.
  function wheelZoomFactor({ deltaY, deltaMode = 0, ctrlKey = false }) {
    const pixels = Number(deltaY) * (deltaMode === 1 ? 33 : deltaMode === 2 ? 100 : 1);
    if (!Number.isFinite(pixels)) return 1;
    // Sevření prstů na touchpadu prohlížeč hlásí jako kolečko s Ctrl a malými čísly.
    return Math.max(0.88, Math.min(1.14, Math.exp(-pixels * (ctrlKey ? 0.01 : 0.0013))));
  }

  const api = Object.freeze({ clampView, pointerDistance, pointerMidpoint, panTransform, pinchTransform, wheelZoomFactor });
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  globalScope.AstroMapGestures = api;
})(typeof window !== "undefined" ? window : globalThis);
