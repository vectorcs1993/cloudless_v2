// ============================================================================
// GroupManager.js — группировка фигур
// ============================================================================

export class GroupManager {
  constructor(groupsRef) {
    this.groups = groupsRef;
    this._counter = 1;
  }

  getGroups() {
    return this.groups.value;
  }

  getGroupById(groupId) {
    return this.groups.value.find((g) => g.id === groupId) || null;
  }

  getGroupForShape(shapeId) {
    return this.groups.value.find((g) => g.memberIds.includes(shapeId)) || null;
  }

  createGroup(shapeIds, name = null) {
    const ids = Array.from(new Set(shapeIds || []));
    if (ids.length < 2) return null;
    const group = {
      id: `group_${Date.now()}_${this._counter++}`,
      name: name || `Группа ${this.groups.value.length + 1}`,
      memberIds: ids,
    };
    this.groups.value.push(group);
    return group;
  }

  addToGroup(groupId, shapeIds) {
    const group = this.getGroupById(groupId);
    if (!group) return false;
    for (const id of shapeIds || []) {
      if (!group.memberIds.includes(id)) group.memberIds.push(id);
    }
    return true;
  }

  removeFromGroup(groupId, shapeIds) {
    const group = this.getGroupById(groupId);
    if (!group) return false;
    const remove = new Set(shapeIds || []);
    group.memberIds = group.memberIds.filter((id) => !remove.has(id));
    if (!group.memberIds.length) this.ungroup(groupId);
    return true;
  }

  removeShapesFromGroups(shapeIds) {
    const remove = new Set(shapeIds || []);
    for (const group of this.groups.value) {
      group.memberIds = group.memberIds.filter((id) => !remove.has(id));
    }
    this.groups.value = this.groups.value.filter((g) => g.memberIds.length > 0);
  }

  ungroup(groupId) {
    const before = this.groups.value.length;
    this.groups.value = this.groups.value.filter((g) => g.id !== groupId);
    return this.groups.value.length !== before;
  }

  ungroupByShapeIds(shapeIds) {
    const ids = new Set(shapeIds || []);
    let changed = false;
    const kept = [];
    for (const group of this.groups.value) {
      if (group.memberIds.some((id) => ids.has(id))) {
        changed = true;
        continue;
      }
      kept.push(group);
    }
    if (changed) this.groups.value = kept;
    return changed;
  }

  // Расширяет набор id всеми участниками затронутых групп
  expandSelection(shapeIds) {
    const result = new Set(shapeIds || []);
    let changed = true;
    while (changed) {
      changed = false;
      for (const group of this.groups.value) {
        if (group.memberIds.some((id) => result.has(id))) {
          for (const id of group.memberIds) {
            if (!result.has(id)) {
              result.add(id);
              changed = true;
            }
          }
        }
      }
    }
    return Array.from(result);
  }

  toJSON() {
    return this.groups.value.map((g) => ({
      id: g.id,
      name: g.name,
      memberIds: [...g.memberIds],
    }));
  }
}
