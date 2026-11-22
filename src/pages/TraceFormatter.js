// TraceFormatter.js - Упрощённый форматер для электрических схем
import { Logger } from './Logger.js';

export class TraceFormatter {
  constructor(layerManager, connectionManager, showNotify) {
    this.layerManager = layerManager;
    this.connectionManager = connectionManager;
    this.showNotify = showNotify;
  }

  format() {
    Logger.info('=== ФОРМАТ ТРАССЫ ===');

    const allElements = this.layerManager.getAllElements();
    const wires = allElements.filter(el => el.type === 'wire');
    const switches = allElements.filter(el => el.type === 'switch');

    Logger.info(`Найдено проводов: ${wires.length}`);
    Logger.info(`Найдено компонентов: ${switches.length}`);

    // Обновляем порты у всех элементов
    let updatedCount = 0;
    for (const layer of this.layerManager.layers.value) {
      for (const el of layer.elements) {
        if (el.updatePorts) {
          el.updatePorts();
          updatedCount++;
        }
      }
    }

    Logger.info(`Обновлено портов у ${updatedCount} элементов`);

    // Восстанавливаем связи
    const restored = this.connectionManager.updateAllPortsAndConnections(10, this.layerManager);
    Logger.info(`Восстановлено связей: ${restored.connected}, разорвано: ${restored.broken}`);

    Logger.success('Форматирование завершено');
  }
}
