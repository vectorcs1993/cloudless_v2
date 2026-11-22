import { Wire } from './Wire.js';
import { Switch } from './Switch.js';
import { Port } from './Port.js';
import { Callout } from './Callout.js';

// ========== ФАБРИКА ==========
export class ElementFactory {
  static createElement(type, id, x, y, params = {}) {

    switch (type) {
      case 'wire':
        const wire = new Wire(id, x, y);
        if (params.rotation !== undefined) wire.rotation = params.rotation;
        if (params.name) wire.name = params.name;
        if (params.color) wire.color = params.color;
        if (params.lineWidth !== undefined) wire.lineWidth = params.lineWidth;
        if (params.length !== undefined) wire._length = params.length;
        wire.showCallout = params.showCallout !== undefined ? params.showCallout : true;
        return wire;

      case 'switch':
        const switchComp = new Switch(id, x, y);
        if (params.rotation !== undefined) switchComp.rotation = params.rotation;
        if (params.name) switchComp.name = params.name;
        if (params.color) switchComp.color = params.color;
        if (params.closed !== undefined) switchComp._closed = params.closed;
        if (params.prefix !== undefined) switchComp._prefix = params.prefix;
        switchComp.showCallout = params.showCallout !== undefined ? params.showCallout : true;
        return switchComp;
      default:
        throw new Error(`Unknown element type: ${type}`);
    }
  }

  static createFromJSON(jsonData) {
    let element = this.createElement(
      jsonData.type,
      jsonData.id,
      jsonData.x,
      jsonData.y,
      {
        rotation: jsonData.rotation,
        name: jsonData.name,
        color: jsonData.color,
        lineWidth: jsonData.lineWidth,
        showCallout: jsonData.showCallout !== undefined ? jsonData.showCallout : true,
        length: jsonData.length,
        closed: jsonData.closed,
        prefix: jsonData.prefix,
      }
    );

    // Восстанавливаем порты
    if (jsonData.ports) {
      element.ports = jsonData.ports.map(p => new Port(
        p.id, p.elementId, p.direction, p.side, p.localX, p.localY, p.worldX, p.worldY
      ));

      // Восстанавливаем связи портов
      element.ports.forEach(port => {
        const foundPort = jsonData.ports.find(op => op.id === port.id);
        if (foundPort) {
          port.connectedElementId = foundPort.connectedElementId || null;
          port.connectedPortId = foundPort.connectedPortId || null;
        }
      });

      // Обновляем мировые координаты портов
      if (typeof element.updatePorts === 'function') {
        element.updatePorts();
      }
    }

    // Восстанавливаем выноски
    if (jsonData.callouts && jsonData.callouts.length > 0) {
      element.callouts = jsonData.callouts.map(c => new Callout(c.id, c.elementId, c.text, c.x, c.y));
    } else {
      element.callouts = [];
    }

    // Обновляем выноски после загрузки
    if (typeof element.updateCalloutText === 'function') {
      element.updateCalloutText();
    }

    return element;
  }

  static createGhostElement(type, x, y) {
    const creators = {
      wire: () => new Wire(-1, x, y),
      switch: () => new Switch(-1, x, y),
    };
    const creator = creators[type];
    return creator ? creator() : null;
  }
}
