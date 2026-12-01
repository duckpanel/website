// Dialogue records keep their Pixi Text objects in two shapes. Everything that
// has to touch every text (destroy, recolor) goes through here, so nobody
// accidentally hands a record to a Text method — that bug froze the ticker.

/**
 * @param {Array<{kind: 'cmd', prompt: any, cmd: any} | {kind: 'out', pre: any, segs: any[]}>} items
 * @param {(text: any) => void} fn
 */
export function eachDialogueText(items, fn) {
  for (const item of items) {
    if (item.kind === 'cmd') {
      fn(item.prompt);
      fn(item.cmd);
    } else {
      fn(item.pre);
      for (const t of item.segs) fn(t);
    }
  }
}
