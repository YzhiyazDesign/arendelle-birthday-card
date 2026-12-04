// Measured inside the Mini photo opening. In a strip these are per-panel coordinates.
const portraitFrame = {left: .45, right: .67, top: .575, bottom: .962};

export function placeUploadedPortrait(cutout, panelWidth, panelHeight, variant, pose, scale = 1, lift = 0) {
  const bounds = cutout.visibleBounds || {x: 0, y: 0, width: cutout.width, height: cutout.height};
  const left = portraitFrame.left * panelWidth;
  const right = portraitFrame.right * panelWidth;
  const bottom = portraitFrame.bottom * panelHeight;
  const fit = Math.min(
    (right - left) / bounds.width,
    (bottom - portraitFrame.top * panelHeight) / bounds.height
  );
  let center = .56;
  if (variant === 'B') center = .50;
  if (variant === 'C') center = pose === 0 ? .58 : .43;
  const subjectWidth = bounds.width * fit;
  const subjectLeft = Math.max(left, Math.min(center * panelWidth - subjectWidth / 2, right - subjectWidth));
  // Anchor the visible silhouette at the same foot line even if the cutout has transparent padding.
  const centeredX = subjectLeft + subjectWidth / 2;
  const adjustedFit = fit * scale;
  return {
    x: centeredX - (bounds.x + bounds.width / 2) * adjustedFit,
    y: bottom - lift * panelHeight - (bounds.y + bounds.height) * adjustedFit,
    width: cutout.width * adjustedFit,
    height: cutout.height * adjustedFit
  };
}
