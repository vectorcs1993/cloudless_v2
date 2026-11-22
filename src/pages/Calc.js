// Calc.js - упрощённый расчёт для электрических схем
import { Logger } from './Logger.js';

export class Calc {
  constructor(elements, options = {}) {
    this.elements = elements;
    this.options = options;
    this.results = null;
  }

  async calculate() {
    Logger.info('═══════════════════════════════════════════');
    Logger.info('     РАСЧЁТ ЭЛЕКТРИЧЕСКОЙ СХЕМЫ');
    Logger.info('═══════════════════════════════════════════');

    try {
      const allElements = this.getAllElements();

      const wires = allElements.filter(el => el.type === 'wire');
      const switches = allElements.filter(el => el.type === 'switch');

      Logger.info(`📦 Всего элементов: ${allElements.length}`);
      Logger.info(`   ├─ Проводов: ${wires.length}`);
      Logger.info(`   └─ Компонентов: ${switches.length}`);

      // Подсчёт общего длины проводов
      let totalLength = 0;
      for (const wire of wires) {
        totalLength += wire._length || 0;
      }
      Logger.info(`📏 Общая длина проводов: ${totalLength.toFixed(0)} мм (${(totalLength / 1000).toFixed(2)} м)`);

      // Подсчёт подключений
      let totalConnections = 0;
      for (const el of allElements) {
        if (el.ports) {
          for (const port of el.ports) {
            if (port.connections && port.connections.length > 0) {
              totalConnections += port.connections.length;
            }
          }
        }
      }
      Logger.info(`🔗 Всего подключений: ${totalConnections / 2}`); // Делим на 2 т.к. каждое соединение учитывается дважды

      // Подсчёт замкнутых/разомкнутых рубильников
      let closedSwitches = 0;
      let openSwitches = 0;
      for (const sw of switches) {
        if (sw._closed) {
          closedSwitches++;
        } else {
          openSwitches++;
        }
      }
      if (switches.length > 0) {
        Logger.info(`⚡ Рубильников: ${switches.length}`);
        Logger.info(`   ├─ Замкнутых: ${closedSwitches}`);
        Logger.info(`   └─ Разомкнутых: ${openSwitches}`);
      }

      this.results = {
        totalElements: allElements.length,
        wires: wires.length,
        switches: switches.length,
        totalLength: totalLength,
        totalConnections: totalConnections / 2,
        closedSwitches: closedSwitches,
        openSwitches: openSwitches
      };

      Logger.success(`✅ Расчёт завершён. Найдено ${allElements.length} элементов.`);
      return this.results;

    } catch (error) {
      Logger.error(`❌ Ошибка расчёта: ${error.message}`);
      throw error;
    }
  }

  getAllElements() {
    const allElements = [];
    const layers = this.elements.value || [];
    for (const layer of layers) {
      if (layer.elements) {
        allElements.push(...layer.elements);
      }
    }
    return allElements;
  }
}
