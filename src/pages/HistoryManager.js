// ============================================================================
// HistoryManager.js — undo/redo на снимках состояния (Command pattern)
// ============================================================================

export class HistoryManager {
  constructor(limit = 120) {
    this.limit = limit;
    this.undoStack = [];
    this.redoStack = [];
    this._last = null;
  }

  reset(snapshot) {
    this.undoStack = [];
    this.redoStack = [];
    this._last = snapshot || null;
  }

  // Вызывается ПЕРЕД изменением: сохраняет текущее состояние
  push(snapshot) {
    if (!snapshot) return;
    if (snapshot === this._last) return;
    this.undoStack.push(snapshot);
    if (this.undoStack.length > this.limit) this.undoStack.shift();
    this.redoStack = [];
    this._last = snapshot;
  }

  undo(currentSnapshot) {
    if (!this.undoStack.length) return null;
    const previous = this.undoStack.pop();
    if (currentSnapshot) this.redoStack.push(currentSnapshot);
    this._last = previous;
    return previous;
  }

  redo(currentSnapshot) {
    if (!this.redoStack.length) return null;
    const next = this.redoStack.pop();
    if (currentSnapshot) this.undoStack.push(currentSnapshot);
    this._last = next;
    return next;
  }

  canUndo() {
    return this.undoStack.length > 0;
  }

  canRedo() {
    return this.redoStack.length > 0;
  }

  clear() {
    this.undoStack = [];
    this.redoStack = [];
    this._last = null;
  }
}
