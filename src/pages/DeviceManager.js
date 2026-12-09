// ============================================================================
// DeviceManager.js — аппараты в рамках проекта
//  • создание, переименование и удаление Device
//  • контроль уникальности БЦО
//  • восстановление из снимка проекта / undo-redo
// ============================================================================

import { nextBco as generateNextBco } from './DeviceLibrary.js';

export function normalizeDevice(data = {}) {
  return {
    deviceId: String(data.deviceId || `dev_${Date.now()}_${Math.floor(Math.random() * 1000)}`),
    templateId: String(data.templateId || ''),
    bco: String(data.bco || '').trim(),
    name: String(data.name || ''),
    createdAt: Number(data.createdAt) || Date.now(),
  };
}

export class DeviceManager {
  constructor(devicesRef) {
    this.devicesRef = devicesRef;
  }

  getAll() {
    return this.devicesRef.value || [];
  }

  getById(deviceId) {
    if (!deviceId) return null;
    return this.getAll().find((d) => d.deviceId === deviceId) || null;
  }

  findByBco(bco, exceptDeviceId = null) {
    const needle = String(bco || '').trim().toUpperCase();
    if (!needle) return null;
    return this.getAll().find(
      (d) => d.deviceId !== exceptDeviceId && String(d.bco || '').trim().toUpperCase() === needle
    ) || null;
  }

  isBcoUnique(bco, exceptDeviceId = null) {
    return !this.findByBco(bco, exceptDeviceId);
  }

  nextBco(prefix) {
    return generateNextBco(prefix, this.getAll().map((d) => d.bco));
  }

  create({ templateId, bco, name, defaultPrefix = 'КМ' }) {
    const safeBco = String(bco || '').trim() || this.nextBco(defaultPrefix);
    if (!this.isBcoUnique(safeBco)) {
      return { ok: false, error: `БЦО «${safeBco}» уже используется` };
    }
    const device = normalizeDevice({
      deviceId: `dev_${Date.now()}_${Math.floor(Math.random() * 1000)}`,
      templateId,
      bco: safeBco,
      name,
    });
    this.devicesRef.value.push(device);
    return { ok: true, device };
  }

  rename(deviceId, bco, name) {
    const device = this.getById(deviceId);
    if (!device) return { ok: false, error: 'Аппарат не найден' };
    const safeBco = String(bco || '').trim();
    if (!safeBco) return { ok: false, error: 'БЦО не может быть пустым' };
    if (!this.isBcoUnique(safeBco, deviceId)) {
      return { ok: false, error: `БЦО «${safeBco}» уже используется` };
    }
    device.bco = safeBco;
    if (name !== undefined) device.name = String(name || '');
    return { ok: true, device };
  }

  remove(deviceId) {
    const device = this.getById(deviceId);
    if (!device) return null;
    this.devicesRef.value = this.getAll().filter((d) => d.deviceId !== deviceId);
    return device;
  }

  setAll(list) {
    this.devicesRef.value = Array.isArray(list) ? list.map(normalizeDevice) : [];
  }

  toJSON() {
    return this.getAll().map((d) => ({ ...d }));
  }
}
