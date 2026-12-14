// Pure path-distance resolver shared by the runtime and regression tests.
export function resolvePathPosition(path, distance){
  if (!Array.isArray(path) || path.length < 2) throw new TypeError('path must contain at least two points');
  const progress = Number.isFinite(distance) ? Math.max(0, distance) : 0;
  let remaining = progress;
  for (let segment = 0; segment < path.length - 1; segment++){
    const [x1, z1] = path[segment];
    const [x2, z2] = path[segment + 1];
    const dx = x2 - x1, dz = z2 - z1;
    const length = Math.hypot(dx, dz);
    if (length <= 1e-9) continue;
    if (remaining <= length){
      const ratio = remaining / length;
      return {
        done:false, segment, segmentDistance:remaining, progress,
        x:x1 + dx * ratio, z:z1 + dz * ratio,
        dirX:dx / length, dirZ:dz / length,
      };
    }
    remaining -= length;
  }
  return { done:true, progress };
}
