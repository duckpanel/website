// Where the DOM email field sits over the canvas.
// The field is a DOM sibling inside .stage, so its origin is already below the
// window's title bar — anchor.y is measured from the top of the canvas.
//
// The field must share the terminal line's baseline: the canvas text is CSS-
// scaled by `scale`, so the DOM font has to be scaled by the same factor, and
// the box centred on the row's optical centre rather than pinned to its top.

const ROW_CENTRE = 0.65; // of the font size, for a monospace line box

/**
 * @param {{x: number, y: number, fullWidth?: boolean}} anchor
 * @param {number} scale CSS px per renderer unit (canvas.clientWidth / layout.W)
 * @param {number} canvasWidth CSS width of the canvas
 * @param {{fontPx: number, inputH: number}} field the renderer's font size in
 *   *canvas* units, and the field's rendered height in CSS px
 * @returns {{left: number, top: number, width: number, fontSize: number}}
 */
export function positionEmail(anchor, scale, canvasWidth, field) {
  const { fontPx, inputH } = field;
  const fontSize = Math.round(fontPx * scale * 10) / 10;
  const centre = anchor.y * scale + fontSize * ROW_CENTRE;
  const top = Math.max(0, Math.round((centre - inputH / 2) * 10) / 10);
  if (anchor.fullWidth) {
    return { left: 12, top, width: Math.round(canvasWidth * 0.55), fontSize };
  }
  return {
    left: Math.round(Math.max(0, anchor.x * scale) * 10) / 10,
    top,
    width: 220,
    fontSize
  };
}
