import { getElementBounds, toFiniteNumber } from './SymbolDocument.js';

// ============================================================================
// ComponentLibrary.js — библиотека электрических компонентов
// Интегрирует DEFS + редактор символов из src/refer/111.html:
//  • встроенные символы (резистор, диод, автомат, логика и т.д.)
//  • пользовательские компоненты (localStorage)
//  • переопределение встроенных символов
// Символы хранятся как наборы примитивов и рисуются в Canvas2D.
// ============================================================================

const STORAGE_CUSTOM = 'cad_custom_components_v1';
const STORAGE_OVERRIDES = 'cad_builtin_overrides_v1';

// ---------------------------------------------------------------------------
// Встроенная библиотека (перенесено из 111.html)
// ---------------------------------------------------------------------------

export const BUILTIN_DEFS = {
  resistor: {
    name: 'Резистор', prefix: 'R', cat: 'basic', labelY: 26, vb: '-36 -22 72 44',
    terminals: [{ x: -30, y: 0 }, { x: 30, y: 0 }],
    draw: () => `<line class="sym" x1="-30" y1="0" x2="-18" y2="0"/>
      <rect class="sym" x="-18" y="-8" width="36" height="16" rx="1.5"/>
      <line class="sym" x1="18" y1="0" x2="30" y2="0"/>`,
  },
  capacitor: {
    name: 'Конденсатор', prefix: 'C', cat: 'basic', labelY: 28, vb: '-36 -24 72 48',
    terminals: [{ x: -30, y: 0 }, { x: 30, y: 0 }],
    draw: () => `<line class="sym" x1="-30" y1="0" x2="-4" y2="0"/>
      <line class="sym" x1="-4" y1="-14" x2="-4" y2="14"/>
      <line class="sym" x1="4" y1="-14" x2="4" y2="14"/>
      <line class="sym" x1="4" y1="0" x2="30" y2="0"/>`,
  },
  inductor: {
    name: 'Катушка', prefix: 'L', cat: 'basic', labelY: 26, vb: '-36 -22 72 44',
    terminals: [{ x: -30, y: 0 }, { x: 30, y: 0 }],
    draw: () => `<line class="sym" x1="-30" y1="0" x2="-20" y2="0"/>
      <path class="sym" d="M-20,0 a5,5 0 0 1 10,0 a5,5 0 0 1 10,0 a5,5 0 0 1 10,0 a5,5 0 0 1 10,0"/>
      <line class="sym" x1="20" y1="0" x2="30" y2="0"/>`,
  },
  lamp: {
    name: 'Лампа', prefix: 'HL', cat: 'basic', labelY: 28, vb: '-36 -24 72 48',
    terminals: [{ x: -30, y: 0 }, { x: 30, y: 0 }],
    draw: () => `<line class="sym" x1="-30" y1="0" x2="-14" y2="0"/>
      <circle class="sym" cx="0" cy="0" r="14"/>
      <line class="sym" x1="-9.9" y1="-9.9" x2="9.9" y2="9.9"/>
      <line class="sym" x1="-9.9" y1="9.9" x2="9.9" y2="-9.9"/>
      <line class="sym" x1="14" y1="0" x2="30" y2="0"/>`,
  },
  switch: {
    name: 'Ключ', prefix: 'SA', cat: 'basic', labelY: 26, vb: '-36 -24 72 48',
    terminals: [{ x: -30, y: 0 }, { x: 30, y: 0 }],
    draw: (c) => c && c.closed
      ? `<line class="sym" x1="-30" y1="0" x2="30" y2="0"/>
         <circle class="sym-fill" cx="-16" cy="0" r="2.6"/>
         <circle class="sym-fill" cx="16" cy="0" r="2.6"/>`
      : `<line class="sym" x1="-30" y1="0" x2="-16" y2="0"/>
         <circle class="sym-fill" cx="-16" cy="0" r="2.6"/>
         <circle class="sym-fill" cx="16" cy="0" r="2.6"/>
         <line class="sym" x1="-14" y1="-2" x2="14" y2="-15"/>
         <line class="sym" x1="16" y1="0" x2="30" y2="0"/>`,
  },
  diode: {
    name: 'Диод', prefix: 'VD', cat: 'basic', labelY: 26, vb: '-36 -24 72 48',
    terminals: [{ x: -30, y: 0 }, { x: 30, y: 0 }],
    draw: () => `<line class="sym" x1="-30" y1="0" x2="-10" y2="0"/>
      <polygon class="sym fill-dark" points="-10,-11 -10,11 10,0"/>
      <line class="sym" x1="10" y1="-11" x2="10" y2="11"/>
      <line class="sym" x1="10" y1="0" x2="30" y2="0"/>`,
  },
  led: {
    name: 'Светодиод', prefix: 'VD', cat: 'basic', labelY: 30, vb: '-36 -32 72 64',
    terminals: [{ x: -30, y: 0 }, { x: 30, y: 0 }],
    draw: () => `<line class="sym" x1="-30" y1="0" x2="-10" y2="0"/>
      <polygon class="sym fill-dark" points="-10,-11 -10,11 10,0"/>
      <line class="sym" x1="10" y1="-11" x2="10" y2="11"/>
      <line class="sym" x1="10" y1="0" x2="30" y2="0"/>
      <line class="sym" x1="0" y1="-16" x2="9" y2="-25"/>
      <polyline class="sym" points="3,-25 9,-25 9,-19"/>
      <line class="sym" x1="10" y1="-14" x2="19" y2="-23"/>
      <polyline class="sym" points="13,-23 19,-23 19,-17"/>`,
  },
  ground: {
    name: 'Земля', prefix: '', cat: 'basic', labelY: 30, vb: '-28 -26 56 52',
    terminals: [{ x: 0, y: -20 }],
    draw: () => `<line class="sym" x1="0" y1="-20" x2="0" y2="0"/>
      <line class="sym" x1="-16" y1="0" x2="16" y2="0"/>
      <line class="sym" x1="-10" y1="7" x2="10" y2="7"/>
      <line class="sym" x1="-4" y1="14" x2="4" y2="14"/>`,
  },
  junction: {
    name: 'Узел', prefix: '', cat: 'basic', labelY: 22, vb: '-22 -22 44 44',
    terminals: [{ x: 0, y: 0 }],
    draw: () => `<circle class="sym-fill" cx="0" cy="0" r="5.5"/>`,
  },
  fuse: {
    name: 'Предохранитель', prefix: 'FU', cat: 'basic', labelY: 26, vb: '-36 -22 72 44',
    terminals: [{ x: -30, y: 0 }, { x: 30, y: 0 }],
    draw: () => `<line class="sym" x1="-30" y1="0" x2="-22" y2="0"/>
      <rect class="sym" x="-22" y="-9" width="44" height="18" rx="3"/>
      <line class="sym" x1="-22" y1="0" x2="22" y2="0"/>
      <line class="sym" x1="22" y1="0" x2="30" y2="0"/>`,
  },
  battery: {
    name: 'Батарея', prefix: 'GB', cat: 'sources', labelY: 28, vb: '-36 -24 72 48',
    terminals: [{ x: -30, y: 0 }, { x: 30, y: 0 }],
    draw: () => `<line class="sym" x1="-30" y1="0" x2="-6" y2="0"/>
      <line class="sym" x1="-6" y1="-15" x2="-6" y2="15"/>
      <line class="sym" x1="6" y1="-8" x2="6" y2="8"/>
      <line class="sym" x1="6" y1="0" x2="30" y2="0"/>`,
  },
  sourceDC: {
    name: 'Источник DC', prefix: 'G', cat: 'sources', labelY: 34, vb: '-36 -26 72 52',
    terminals: [{ x: -30, y: 0 }, { x: 30, y: 0 }],
    draw: () => `<line class="sym" x1="-30" y1="0" x2="-16" y2="0"/>
      <circle class="sym" cx="0" cy="0" r="16"/>
      <line class="sym" x1="16" y1="0" x2="30" y2="0"/>
      <line class="sym" x1="-8" y1="-6" x2="-8" y2="6"/>
      <line class="sym" x1="-12" y1="0" x2="-4" y2="0"/>
      <line class="sym" x1="4" y1="0" x2="12" y2="0"/>`,
  },
  sourceAC: {
    name: 'Источник AC', prefix: 'G', cat: 'sources', labelY: 34, vb: '-36 -26 72 52',
    terminals: [{ x: -30, y: 0 }, { x: 30, y: 0 }],
    draw: () => `<line class="sym" x1="-30" y1="0" x2="-16" y2="0"/>
      <circle class="sym" cx="0" cy="0" r="16"/>
      <line class="sym" x1="16" y1="0" x2="30" y2="0"/>
      <path class="sym" d="M-9,0 Q-4.5,-9 0,0 T9,0"/>`,
  },
  currentSource: {
    name: 'Источник I', prefix: 'G', cat: 'sources', labelY: 34, vb: '-36 -26 72 52',
    terminals: [{ x: -30, y: 0 }, { x: 30, y: 0 }],
    draw: () => `<line class="sym" x1="-30" y1="0" x2="-16" y2="0"/>
      <circle class="sym" cx="0" cy="0" r="16"/>
      <line class="sym" x1="16" y1="0" x2="30" y2="0"/>
      <line class="sym" x1="0" y1="8" x2="0" y2="-6"/>
      <polyline class="sym" points="-4,-2 0,-6 4,-2"/>`,
  },
  contactor: {
    name: 'Контактор', prefix: 'KM', cat: 'power', labelY: 34, vb: '-36 -26 72 52',
    terminals: [{ x: -30, y: 0 }, { x: 30, y: 0 }],
    draw: () => `<line class="sym" x1="-30" y1="0" x2="-18" y2="0"/>
      <rect class="sym" x="-18" y="-12" width="36" height="24" rx="2"/>
      <line class="sym" x1="18" y1="0" x2="30" y2="0"/>
      <text class="txt" x="0" y="4" text-anchor="middle" font-size="10">KM</text>`,
  },
  // --- Составные аппараты: части (катушки и контакты) ----------------------
  coil_km: {
    name: 'Катушка', prefix: 'KM', defaultBcoPrefix: 'KM', cat: 'power', labelY: 34, vb: '-36 -26 72 52',
    pins: [{ name: 'A1', x: -30, y: 0 }, { name: 'A2', x: 30, y: 0 }],
    draw: () => `<line class="sym" x1="-30" y1="0" x2="-18" y2="0"/>
      <rect class="sym" x="-18" y="-12" width="36" height="24" rx="2"/>
      <line class="sym" x1="18" y1="0" x2="30" y2="0"/>`,
  },
  coil_k: {
    name: 'Катушка реле', prefix: 'K', defaultBcoPrefix: 'K', cat: 'control', labelY: 34, vb: '-36 -26 72 52',
    pins: [{ name: 'A1', x: -30, y: 0 }, { name: 'A2', x: 30, y: 0 }],
    draw: () => `<line class="sym" x1="-30" y1="0" x2="-18" y2="0"/>
      <rect class="sym" x="-18" y="-12" width="36" height="24" rx="2"/>
      <line class="sym" x1="18" y1="0" x2="30" y2="0"/>`,
  },
  contact_no: {
    name: 'Контакт NO', prefix: 'KM', defaultBcoPrefix: 'KM', cat: 'power', labelY: 34, vb: '-36 -26 72 52',
    pins: [{ name: '1', x: -30, y: 0 }, { name: '2', x: 30, y: 0 }],
    draw: () => `<line class="sym" x1="-30" y1="0" x2="-16" y2="0"/>
      <circle class="sym-fill" cx="-16" cy="0" r="2.6"/>
      <circle class="sym-fill" cx="16" cy="0" r="2.6"/>
      <line class="sym" x1="-14" y1="-2" x2="14" y2="-15"/>
      <line class="sym" x1="16" y1="0" x2="30" y2="0"/>`,
  },
  contact_nc: {
    name: 'Контакт NC', prefix: 'KM', defaultBcoPrefix: 'KM', cat: 'power', labelY: 34, vb: '-36 -26 72 52',
    pins: [{ name: '1', x: -30, y: 0 }, { name: '2', x: 30, y: 0 }],
    draw: () => `<line class="sym" x1="-30" y1="0" x2="30" y2="0"/>
      <circle class="sym-fill" cx="-16" cy="0" r="2.6"/>
      <circle class="sym-fill" cx="16" cy="0" r="2.6"/>
      <line class="sym" x1="0" y1="-16" x2="0" y2="-6"/>`,
  },
  contact_aux_no: {
    name: 'Вспом. контакт NO', prefix: 'KM', defaultBcoPrefix: 'KM', cat: 'control', labelY: 34, vb: '-36 -26 72 52',
    pins: [{ name: '13', x: -30, y: 0 }, { name: '14', x: 30, y: 0 }],
    draw: () => `<line class="sym" x1="-30" y1="0" x2="-16" y2="0"/>
      <circle class="sym-fill" cx="-16" cy="0" r="2.6"/>
      <circle class="sym-fill" cx="16" cy="0" r="2.6"/>
      <line class="sym" x1="-14" y1="-2" x2="14" y2="-15"/>
      <line class="sym" x1="16" y1="0" x2="30" y2="0"/>`,
  },
  contact_aux_nc: {
    name: 'Вспом. контакт NC', prefix: 'KM', defaultBcoPrefix: 'KM', cat: 'control', labelY: 34, vb: '-36 -26 72 52',
    pins: [{ name: '13', x: -30, y: 0 }, { name: '14', x: 30, y: 0 }],
    draw: () => `<line class="sym" x1="-30" y1="0" x2="30" y2="0"/>
      <circle class="sym-fill" cx="-16" cy="0" r="2.6"/>
      <circle class="sym-fill" cx="16" cy="0" r="2.6"/>
      <line class="sym" x1="0" y1="-16" x2="0" y2="-6"/>`,
  },
  breaker: {
    name: 'Автомат', prefix: 'QF', cat: 'power', labelY: 36, vb: '-36 -32 72 64',
    terminals: [{ x: -30, y: 0 }, { x: 30, y: 0 }],
    draw: () => `<line class="sym" x1="-30" y1="0" x2="-16" y2="0"/>
      <circle class="sym-fill" cx="-16" cy="0" r="2.5"/>
      <line class="sym" x1="-14" y1="-2" x2="14" y2="-14"/>
      <circle class="sym-fill" cx="16" cy="0" r="2.5"/>
      <line class="sym" x1="16" y1="0" x2="30" y2="0"/>
      <line class="sym" x1="0" y1="-16" x2="0" y2="-22"/>
      <rect class="sym" x="-5" y="-30" width="10" height="8" rx="1"/>`,
  },
  knifeSwitch: {
    name: 'Рубильник', prefix: 'QS', cat: 'power', labelY: 36, vb: '-36 -32 72 64',
    terminals: [{ x: -30, y: 0 }, { x: 30, y: 0 }],
    draw: () => `<line class="sym" x1="-30" y1="0" x2="-14" y2="0"/>
      <circle class="sym-fill" cx="-14" cy="0" r="3"/>
      <line class="sym" x1="-14" y1="-2" x2="12" y2="-22"/>
      <circle class="sym-fill" cx="16" cy="0" r="3"/>
      <line class="sym" x1="16" y1="0" x2="30" y2="0"/>`,
  },
  rccb: {
    name: 'УЗО', prefix: 'QFD', cat: 'power', labelY: 38, vb: '-36 -34 72 68',
    terminals: [{ x: -30, y: 0 }, { x: 30, y: 0 }],
    draw: () => `<line class="sym" x1="-30" y1="0" x2="-16" y2="0"/>
      <circle class="sym-fill" cx="-16" cy="0" r="2.5"/>
      <line class="sym" x1="-14" y1="-2" x2="14" y2="-14"/>
      <circle class="sym-fill" cx="16" cy="0" r="2.5"/>
      <line class="sym" x1="16" y1="0" x2="30" y2="0"/>
      <circle class="sym" cx="0" cy="-22" r="7"/>
      <text class="txt" x="0" y="-18" text-anchor="middle" font-size="10">T</text>`,
  },
  transformer: {
    name: 'Трансформатор', prefix: 'T', cat: 'power', labelY: 38, vb: '-42 -32 84 64',
    terminals: [{ x: -36, y: -16 }, { x: -36, y: 16 }, { x: 36, y: -16 }, { x: 36, y: 16 }],
    draw: () => `<line class="sym" x1="-36" y1="-16" x2="-20" y2="-16"/>
      <line class="sym" x1="-36" y1="16" x2="-20" y2="16"/>
      <path class="sym" d="M-20,-16 a8,8 0 0 0 0,16 a8,8 0 0 0 0,16"/>
      <line class="sym" x1="-5" y1="-20" x2="-5" y2="20"/>
      <line class="sym" x1="5" y1="-20" x2="5" y2="20"/>
      <path class="sym" d="M20,-16 a8,8 0 0 1 0,16 a8,8 0 0 1 0,16"/>
      <line class="sym" x1="20" y1="-16" x2="36" y2="-16"/>
      <line class="sym" x1="20" y1="16" x2="36" y2="16"/>`,
  },
  diodeBridge: {
    name: 'Диодный мост', prefix: 'UZ', cat: 'power', labelY: 48, vb: '-42 -32 84 64',
    terminals: [{ x: -32, y: -14 }, { x: -32, y: 14 }, { x: 32, y: -14 }, { x: 32, y: 14 }],
    draw: () => `<line class="sym" x1="-32" y1="-14" x2="-22" y2="-14"/>
      <line class="sym" x1="-32" y1="14" x2="-22" y2="14"/>
      <line class="sym" x1="22" y1="-14" x2="32" y2="-14"/>
      <line class="sym" x1="22" y1="14" x2="32" y2="14"/>
      <rect class="sym" x="-22" y="-22" width="44" height="44" rx="3"/>
      <path class="sym" d="M-16,-6 Q-12,-14 -8,-6 T0,-6"/>
      <text class="txt" x="12" y="-2" text-anchor="middle" font-size="13">+</text>
      <text class="txt" x="12" y="12" text-anchor="middle" font-size="13">−</text>`,
  },
  thyristor: {
    name: 'Тиристор', prefix: 'VS', cat: 'power', labelY: 32, vb: '-36 -30 72 64',
    terminals: [{ x: -30, y: 0 }, { x: 30, y: 0 }, { x: 0, y: 26 }],
    draw: () => `<line class="sym" x1="-30" y1="0" x2="-10" y2="0"/>
      <polygon class="sym fill-dark" points="-10,-11 -10,11 10,0"/>
      <line class="sym" x1="10" y1="-11" x2="10" y2="11"/>
      <line class="sym" x1="10" y1="0" x2="30" y2="0"/>
      <line class="sym" x1="0" y1="0" x2="0" y2="26"/>`,
  },
  triac: {
    name: 'Симистор', prefix: 'VS', cat: 'power', labelY: 32, vb: '-36 -30 72 64',
    terminals: [{ x: -30, y: 0 }, { x: 30, y: 0 }, { x: 0, y: 26 }],
    draw: () => `<line class="sym" x1="-30" y1="0" x2="-10" y2="0"/>
      <polygon class="sym fill-dark" points="-10,-12 -10,12 0,0"/>
      <polygon class="sym fill-dark" points="10,-12 10,12 0,0"/>
      <line class="sym" x1="10" y1="0" x2="30" y2="0"/>
      <line class="sym" x1="0" y1="0" x2="0" y2="26"/>`,
  },
  mosfet: {
    name: 'MOSFET', prefix: 'VT', cat: 'power', labelY: 36, vb: '-36 -30 72 60',
    terminals: [{ x: -30, y: 0 }, { x: 18, y: -22 }, { x: 18, y: 22 }],
    draw: () => `<line class="sym" x1="-30" y1="0" x2="-18" y2="0"/>
      <line class="sym" x1="-18" y1="-12" x2="-18" y2="12"/>
      <line class="sym" x1="-10" y1="-12" x2="-10" y2="-6"/>
      <line class="sym" x1="-10" y1="-3" x2="-10" y2="3"/>
      <line class="sym" x1="-10" y1="6" x2="-10" y2="12"/>
      <line class="sym" x1="-10" y1="-9" x2="18" y2="-9"/>
      <line class="sym" x1="18" y1="-9" x2="18" y2="-22"/>
      <line class="sym" x1="-10" y1="9" x2="18" y2="9"/>
      <line class="sym" x1="18" y1="9" x2="18" y2="22"/>
      <line class="sym" x1="-10" y1="0" x2="10" y2="0"/>
      <polygon class="sym fill-dark" points="-4,0 -10,-3 -10,3"/>`,
  },
  igbt: {
    name: 'IGBT', prefix: 'VT', cat: 'power', labelY: 36, vb: '-36 -30 72 60',
    terminals: [{ x: -30, y: 0 }, { x: 18, y: -22 }, { x: 18, y: 22 }],
    draw: () => `<line class="sym" x1="-30" y1="0" x2="-18" y2="0"/>
      <line class="sym" x1="-18" y1="-14" x2="-18" y2="14"/>
      <line class="sym" x1="-10" y1="-12" x2="-10" y2="-6"/>
      <line class="sym" x1="-10" y1="-3" x2="-10" y2="3"/>
      <line class="sym" x1="-10" y1="6" x2="-10" y2="12"/>
      <line class="sym" x1="-10" y1="-9" x2="18" y2="-9"/>
      <line class="sym" x1="18" y1="-9" x2="18" y2="-22"/>
      <line class="sym" x1="-10" y1="9" x2="18" y2="9"/>
      <line class="sym" x1="18" y1="9" x2="18" y2="22"/>
      <line class="sym" x1="-10" y1="0" x2="18" y2="0"/>
      <polygon class="sym fill-dark" points="18,0 10,-3 10,3"/>`,
  },
  motor: {
    name: 'Мотор', prefix: 'M', cat: 'power', labelY: 30, vb: '-36 -26 72 52',
    terminals: [{ x: -30, y: 0 }, { x: 30, y: 0 }],
    draw: () => `<line class="sym" x1="-30" y1="0" x2="-14" y2="0"/>
      <circle class="sym" cx="0" cy="0" r="14"/>
      <line class="sym" x1="14" y1="0" x2="30" y2="0"/>
      <text class="txt" x="0" y="5" text-anchor="middle">M</text>`,
  },
  motor3ph: {
    name: 'Мотор 3ф', prefix: 'M', cat: 'power', labelY: 46, vb: '-38 -34 76 72',
    terminals: [{ x: 0, y: -28 }, { x: -26, y: 22 }, { x: 26, y: 22 }],
    draw: () => `<circle class="sym" cx="0" cy="0" r="16"/>
      <text class="txt" x="0" y="1" text-anchor="middle" font-size="13">M</text>
      <text class="txt" x="0" y="12" text-anchor="middle" font-size="9">3~</text>
      <line class="sym" x1="0" y1="-16" x2="0" y2="-28"/>
      <line class="sym" x1="-14" y1="8" x2="-26" y2="22"/>
      <line class="sym" x1="14" y1="8" x2="26" y2="22"/>`,
  },
  relay: {
    name: 'Реле', prefix: 'K', cat: 'control', labelY: 34, vb: '-36 -28 72 56',
    terminals: [{ x: -30, y: 0 }, { x: 30, y: 0 }],
    draw: () => `<line class="sym" x1="-30" y1="0" x2="-18" y2="0"/>
      <rect class="sym" x="-18" y="-12" width="36" height="24" rx="2"/>
      <line class="sym" x1="18" y1="0" x2="30" y2="0"/>
      <text class="txt" x="0" y="4" text-anchor="middle" font-size="11">K</text>`,
  },
  timeRelay: {
    name: 'Реле времени', prefix: 'KT', cat: 'control', labelY: 38, vb: '-36 -30 72 60',
    terminals: [{ x: -30, y: 0 }, { x: 30, y: 0 }],
    draw: () => `<line class="sym" x1="-30" y1="0" x2="-18" y2="0"/>
      <rect class="sym" x="-18" y="-14" width="36" height="28" rx="2"/>
      <line class="sym" x1="18" y1="0" x2="30" y2="0"/>
      <circle class="sym" cx="0" cy="0" r="8"/>
      <line class="sym" x1="0" y1="-6" x2="0" y2="0"/>
      <line class="sym" x1="0" y1="0" x2="5" y2="0"/>`,
  },
  ammeter: {
    name: 'Амперметр', prefix: 'PA', cat: 'control', labelY: 28, vb: '-36 -24 72 48',
    terminals: [{ x: -30, y: 0 }, { x: 30, y: 0 }],
    draw: () => `<line class="sym" x1="-30" y1="0" x2="-14" y2="0"/>
      <circle class="sym" cx="0" cy="0" r="14"/>
      <line class="sym" x1="14" y1="0" x2="30" y2="0"/>
      <text class="txt" x="0" y="5" text-anchor="middle">A</text>`,
  },
  voltmeter: {
    name: 'Вольтметр', prefix: 'PV', cat: 'control', labelY: 28, vb: '-36 -24 72 48',
    terminals: [{ x: -30, y: 0 }, { x: 30, y: 0 }],
    draw: () => `<line class="sym" x1="-30" y1="0" x2="-14" y2="0"/>
      <circle class="sym" cx="0" cy="0" r="14"/>
      <line class="sym" x1="14" y1="0" x2="30" y2="0"/>
      <text class="txt" x="0" y="5" text-anchor="middle">V</text>`,
  },
  transistor: {
    name: 'Транзистор', prefix: 'VT', cat: 'signal', labelY: 38, vb: '-36 -30 72 60',
    terminals: [{ x: -30, y: 0 }, { x: 18, y: -22 }, { x: 18, y: 22 }],
    draw: () => `<line class="sym" x1="-30" y1="0" x2="-10" y2="0"/>
      <line class="sym" x1="-10" y1="-14" x2="-10" y2="14"/>
      <line class="sym" x1="-10" y1="-6" x2="10" y2="-18"/>
      <line class="sym" x1="10" y1="-18" x2="18" y2="-18"/>
      <line class="sym" x1="18" y1="-18" x2="18" y2="-22"/>
      <line class="sym" x1="-10" y1="6" x2="10" y2="18"/>
      <line class="sym" x1="10" y1="18" x2="18" y2="18"/>
      <line class="sym" x1="18" y1="18" x2="18" y2="22"/>
      <polygon class="sym fill-dark" points="4.3,14.5 -1.5,14.5 1.5,9.5"/>`,
  },
  opamp: {
    name: 'Операц. усилитель', prefix: 'DA', cat: 'signal', labelY: 38, vb: '-38 -30 76 60',
    terminals: [{ x: -30, y: -12 }, { x: -30, y: 12 }, { x: 30, y: 0 }],
    draw: () => `<line class="sym" x1="-30" y1="-12" x2="-18" y2="-12"/>
      <line class="sym" x1="-30" y1="12" x2="-18" y2="12"/>
      <polygon class="sym" points="-18,-22 -18,22 26,0" fill="none"/>
      <line class="sym" x1="26" y1="0" x2="30" y2="0"/>
      <text class="txt" x="-11" y="-8" text-anchor="middle" font-size="12">−</text>
      <text class="txt" x="-11" y="16" text-anchor="middle" font-size="12">+</text>`,
  },
  gateAND: {
    name: 'И (AND)', prefix: 'DD', cat: 'signal', labelY: 38, vb: '-38 -30 76 60',
    terminals: [{ x: -30, y: -12 }, { x: -30, y: 12 }, { x: 30, y: 0 }],
    draw: () => `<line class="sym" x1="-30" y1="-12" x2="-20" y2="-12"/>
      <line class="sym" x1="-30" y1="12" x2="-20" y2="12"/>
      <line class="sym" x1="12" y1="0" x2="30" y2="0"/>
      <path class="sym" d="M-20,-20 L-8,-20 A20,20 0 0 1 -8,20 L-20,20 Z"/>
      <text class="txt" x="-9" y="5" text-anchor="middle" font-size="12">\u0026amp;</text>`,
  },
  gateOR: {
    name: 'ИЛИ (OR)', prefix: 'DD', cat: 'signal', labelY: 38, vb: '-38 -30 76 60',
    terminals: [{ x: -30, y: -12 }, { x: -30, y: 12 }, { x: 30, y: 0 }],
    draw: () => `<line class="sym" x1="-30" y1="-12" x2="-22" y2="-12"/>
      <line class="sym" x1="-30" y1="12" x2="-22" y2="12"/>
      <line class="sym" x1="22" y1="0" x2="30" y2="0"/>
      <path class="sym" d="M-22,-20 Q-10,0 -22,20 Q0,20 22,0 Q0,-20 -22,-20 Z"/>
      <text class="txt" x="-7" y="5" text-anchor="middle" font-size="12">1</text>`,
  },
  gateNOT: {
    name: 'НЕ (NOT)', prefix: 'DD', cat: 'signal', labelY: 34, vb: '-38 -28 76 56',
    terminals: [{ x: -30, y: 0 }, { x: 30, y: 0 }],
    draw: () => `<line class="sym" x1="-30" y1="0" x2="-18" y2="0"/>
      <polygon class="sym" points="-18,-18 -18,18 10,0" fill="none"/>
      <circle class="sym" cx="15" cy="0" r="5"/>
      <line class="sym" x1="20" y1="0" x2="30" y2="0"/>`,
  },
  gateNAND: {
    name: 'И-НЕ (NAND)', prefix: 'DD', cat: 'signal', labelY: 38, vb: '-38 -30 76 60',
    terminals: [{ x: -30, y: -12 }, { x: -30, y: 12 }, { x: 30, y: 0 }],
    draw: () => `<line class="sym" x1="-30" y1="-12" x2="-20" y2="-12"/>
      <line class="sym" x1="-30" y1="12" x2="-20" y2="12"/>
      <line class="sym" x1="20" y1="0" x2="30" y2="0"/>
      <path class="sym" d="M-20,-20 L-8,-20 A20,20 0 0 1 -8,20 L-20,20 Z"/>
      <circle class="sym" cx="16" cy="0" r="4"/>
      <text class="txt" x="-9" y="5" text-anchor="middle" font-size="12">\u0026amp;</text>`,
  },
  gateXOR: {
    name: 'Искл-ИЛИ (XOR)', prefix: 'DD', cat: 'signal', labelY: 38, vb: '-40 -30 80 60',
    terminals: [{ x: -32, y: -12 }, { x: -32, y: 12 }, { x: 30, y: 0 }],
    draw: () => `<line class="sym" x1="-32" y1="-12" x2="-26" y2="-12"/>
      <line class="sym" x1="-32" y1="12" x2="-26" y2="12"/>
      <line class="sym" x1="22" y1="0" x2="30" y2="0"/>
      <path class="sym" d="M-28,-20 Q-16,0 -28,20"/>
      <path class="sym" d="M-22,-20 Q-10,0 -22,20 Q0,20 22,0 Q0,-20 -22,-20 Z"/>
      <text class="txt" x="-6" y="5" text-anchor="middle" font-size="11">=1</text>`,
  },
};

export const CATEGORIES = [
  { id: 'all', name: 'Все' },
  { id: 'basic', name: 'Базовые' },
  { id: 'sources', name: 'Источники' },
  { id: 'power', name: 'Силовые' },
  { id: 'control', name: 'Управление' },
  { id: 'signal', name: 'Логика' },
  { id: 'custom', name: 'Мои' },
];

// ---------------------------------------------------------------------------
// Состояние библиотеки
// ---------------------------------------------------------------------------

const registry = new Map();
const originals = new Map();
let customComps = [];
let overrides = {};
const listeners = new Set();
let initialized = false;

function notify() {
  listeners.forEach((fn) => {
    try { fn(); } catch (e) { console.warn(e); }
  });
}

export function subscribeLibrary(fn) {
  listeners.add(fn);
  return () => listeners.delete(fn);
}

// ---------------------------------------------------------------------------
// Парсинг SVG → примитивы
// ---------------------------------------------------------------------------

function parsePoints(str) {
  return String(str || '')
    .trim()
    .split(/\s+/)
    .map((pair) => pair.split(',').map(Number))
    .filter(([x, y]) => Number.isFinite(x) && Number.isFinite(y))
    .map(([x, y]) => ({ x, y }));
}

function elementFromNode(node) {
  const tag = node.tagName.toLowerCase();
  const num = (attr) => {
    const v = parseFloat(node.getAttribute(attr));
    return Number.isFinite(v) ? v : 0;
  };
  const classes = node.getAttribute('class') || '';
  const filled = /sym-fill|fill-dark/.test(classes);
  switch (tag) {
    case 'line':
      return { type: 'line', x1: num('x1'), y1: num('y1'), x2: num('x2'), y2: num('y2') };
    case 'rect':
      return { type: 'rect', x: num('x'), y: num('y'), w: num('width'), h: num('height'), rx: num('rx'), filled };
    case 'circle':
      return { type: 'circle', cx: num('cx'), cy: num('cy'), r: num('r'), filled };
    case 'ellipse':
      return { type: 'ellipse', cx: num('cx'), cy: num('cy'), rx: num('rx'), ry: num('ry'), filled };
    case 'polyline':
      return { type: 'polyline', points: parsePoints(node.getAttribute('points')) };
    case 'polygon':
      return { type: 'polygon', points: parsePoints(node.getAttribute('points')), filled };
    case 'path':
      return { type: 'path', d: node.getAttribute('d') || '', filled };
    case 'text': {
      let size = parseFloat(node.getAttribute('font-size'));
      if (!Number.isFinite(size)) {
        const m = /font-size:\s*([\d.]+)/.exec(node.getAttribute('style') || '');
        if (m) size = parseFloat(m[1]);
      }
      if (!Number.isFinite(size)) size = 10;
      return {
        type: 'text',
        x: num('x'),
        y: num('y'),
        text: node.textContent || '',
        size,
        anchor: node.getAttribute('text-anchor') || 'start',
      };
    }
    default:
      return null;
  }
}

export function parseSVGToElements(svgString) {
  if (typeof DOMParser === 'undefined') return [];
  const doc = new DOMParser().parseFromString(
    `<svg xmlns="http://www.w3.org/2000/svg">${svgString}</svg>`,
    'image/svg+xml'
  );
  const root = doc.documentElement;
  if (root.querySelector('parsererror')) return [];
  return Array.from(root.children).map(elementFromNode).filter(Boolean);
}

// ---------------------------------------------------------------------------
// Сериализация примитивов → SVG
// ---------------------------------------------------------------------------

export function escapeXML(value) {
  return String(value == null ? '' : value).replace(/[&<>"']/g, (m) => {
    switch (m) {
      case '&': return '\u0026amp;';
      case '<': return '\u0026lt;';
      case '>': return '\u0026gt;';
      case '"': return '\u0026quot;';
      default: return '\u0026#39;';
    }
  });
}

function pointsToString(points) {
  return (points || []).map((p) => `${p.x},${p.y}`).join(' ');
}

export function elementsToSVG(elements, options = {}) {
  const cls = options.className || 'sym';
  const stroke = options.stroke;
  const strokeAttr = stroke ? ` stroke="${stroke}"` : '';
  return (elements || []).map((el) => {
    let markup = '';
    switch (el.type) {
      case 'line':
        markup = `<line class="${cls}" x1="${el.x1}" y1="${el.y1}" x2="${el.x2}" y2="${el.y2}"${strokeAttr}/>`;
        break;
      case 'rect':
        markup = `<rect class="${el.filled ? 'sym-fill' : cls}" x="${el.x}" y="${el.y}" width="${el.w}" height="${el.h}"${el.rx ? ` rx="${el.rx}"` : ''}${strokeAttr}/>`;
        break;
      case 'circle':
        markup = el.filled
          ? `<circle class="sym-fill" cx="${el.cx}" cy="${el.cy}" r="${el.r}"${strokeAttr}/>`
          : `<circle class="${cls}" cx="${el.cx}" cy="${el.cy}" r="${el.r}"${strokeAttr}/>`;
        break;
      case 'ellipse':
        markup = `<ellipse class="${el.filled ? 'sym-fill' : cls}" cx="${el.cx}" cy="${el.cy}" rx="${el.rx}" ry="${el.ry}"${strokeAttr}/>`;
        break;
      case 'arc': {
        const r = Math.max(0.01, el.r);
        const startRad = ((toFiniteNumber(el.startAngle, 0)) * Math.PI) / 180;
        const endRad = ((toFiniteNumber(el.endAngle, 90)) * Math.PI) / 180;
        const x1 = el.cx + r * Math.cos(startRad);
        const y1 = el.cy + r * Math.sin(startRad);
        const x2 = el.cx + r * Math.cos(endRad);
        const y2 = el.cy + r * Math.sin(endRad);
        const largeArc = Math.abs(endRad - startRad) > Math.PI ? 1 : 0;
        const sweep = endRad > startRad ? 1 : 0;
        markup = `<path class="${cls}" d="M ${x1} ${y1} A ${r} ${r} 0 ${largeArc} ${sweep} ${x2} ${y2}"${strokeAttr}/>`;
        break;
      }
      case 'polyline':
        markup = `<polyline class="${cls}" points="${pointsToString(el.points)}"${strokeAttr}/>`;
        break;
      case 'polygon':
        markup = `<polygon class="${cls}${el.filled ? ' fill-dark' : ''}" points="${pointsToString(el.points)}"${strokeAttr}/>`;
        break;
      case 'path':
        markup = `<path class="${cls}${el.filled ? ' fill-dark' : ''}" d="${escapeXML(el.d)}"${strokeAttr}/>`;
        break;
      case 'text':
        markup = `<text class="txt" x="${el.x}" y="${el.y}" text-anchor="${el.anchor || 'middle'}" style="font-size:${el.size || 10}px">${escapeXML(el.text)}</text>`;
        break;
      default:
        markup = '';
    }
    const rot = Number(el.rotation) || 0;
    if (rot) {
      const b = getElementBounds(el);
      const cx = b.x + b.w / 2;
      const cy = b.y + b.h / 2;
      markup = `<g transform="rotate(${rot} ${cx} ${cy})">${markup}</g>`;
    }
    return markup;
  }).join('');
}

// ---------------------------------------------------------------------------
// Canvas2D-рендер компонента
// ---------------------------------------------------------------------------

const LINE_TYPE_DASH = {
  solid: [],
  dashed: [8, 5],
  dotted: [3, 3],
};

function applyLineType(ctx, el) {
  const lt = el.lineType || 'solid';
  const dash = LINE_TYPE_DASH[lt] || LINE_TYPE_DASH.solid;
  ctx.setLineDash(dash);
}

export function drawComponentElements(ctx, elements, options = {}) {
  const stroke = options.stroke || '#0f172a';
  ctx.save();
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  for (const el of elements || []) {
    ctx.save();
    const rot = Number(el.rotation) || 0;
    if (rot) {
      const b = getElementBounds(el);
      const cx = b.x + b.w / 2;
      const cy = b.y + b.h / 2;
      ctx.translate(cx, cy);
      ctx.rotate((rot * Math.PI) / 180);
      ctx.translate(-cx, -cy);
    }
    ctx.strokeStyle = stroke;
    ctx.fillStyle = stroke;
    ctx.lineWidth = Number(el.strokeWidth) || 2;
    applyLineType(ctx, el);
    switch (el.type) {
      case 'line':
        ctx.beginPath();
        ctx.moveTo(el.x1, el.y1);
        ctx.lineTo(el.x2, el.y2);
        ctx.stroke();
        break;
      case 'rect':
        ctx.beginPath();
        if (el.rx) {
          if (typeof ctx.roundRect === 'function') ctx.roundRect(el.x, el.y, el.w, el.h, el.rx);
          else ctx.rect(el.x, el.y, el.w, el.h);
        } else {
          ctx.rect(el.x, el.y, el.w, el.h);
        }
        if (el.filled) ctx.fill();
        ctx.stroke();
        break;
      case 'circle':
        ctx.beginPath();
        ctx.arc(el.cx, el.cy, Math.max(el.r, 0.01), 0, Math.PI * 2);
        if (el.filled) ctx.fill();
        ctx.stroke();
        break;
      case 'ellipse':
        ctx.beginPath();
        ctx.ellipse(el.cx, el.cy, Math.max(el.rx, 0.01), Math.max(el.ry, 0.01), 0, 0, Math.PI * 2);
        if (el.filled) ctx.fill();
        ctx.stroke();
        break;
      case 'arc': {
        const r = Math.max(0.01, el.r);
        const startRad = ((toFiniteNumber(el.startAngle, 0)) * Math.PI) / 180;
        const endRad = ((toFiniteNumber(el.endAngle, 90)) * Math.PI) / 180;
        ctx.beginPath();
        ctx.arc(el.cx, el.cy, r, startRad, endRad);
        ctx.stroke();
        break;
      }
      case 'polyline': {
        if (!el.points || el.points.length < 2) break;
        ctx.beginPath();
        ctx.moveTo(el.points[0].x, el.points[0].y);
        for (let i = 1; i < el.points.length; i++) ctx.lineTo(el.points[i].x, el.points[i].y);
        if (el.closed) ctx.closePath();
        if (el.closed && el.filled) ctx.fill();
        ctx.stroke();
        break;
      }
      case 'polygon': {
        if (!el.points || el.points.length < 2) break;
        ctx.beginPath();
        ctx.moveTo(el.points[0].x, el.points[0].y);
        for (let i = 1; i < el.points.length; i++) ctx.lineTo(el.points[i].x, el.points[i].y);
        ctx.closePath();
        if (el.filled) ctx.fill();
        ctx.stroke();
        break;
      }
      case 'path': {
        try {
          const path = new Path2D(el.d);
          if (el.filled) ctx.fill(path);
          ctx.stroke(path);
        } catch (e) { /* некорректный path игнорируем */ }
        break;
      }
      case 'text':
        ctx.font = `600 ${el.size || 10}px sans-serif`;
        ctx.textAlign = el.anchor === 'middle' ? 'center' : el.anchor === 'end' ? 'right' : 'left';
        ctx.textBaseline = 'middle';
        ctx.fillText(el.text, el.x, el.y);
        break;
      default:
        break;
    }
    ctx.setLineDash([]);
    ctx.restore();
  }
  ctx.restore();
}

// ---------------------------------------------------------------------------
// Регистрация / доступ
// ---------------------------------------------------------------------------

function normalizeVB(vb) {
  if (!vb) return { x: -40, y: -40, w: 80, h: 80 };
  if (typeof vb === 'string') {
    const [x, y, w, h] = vb.split(/\s+/).map(Number);
    return { x: x || 0, y: y || 0, w: w || 80, h: h || 80 };
  }
  return {
    x: Number(vb.x) || 0,
    y: Number(vb.y) || 0,
    w: Number(vb.w) || 80,
    h: Number(vb.h) || 80,
  };
}

// Нормализация групп проходных выводов (клеммные блоки, шины, земля).
// Поддерживает pinGroups: [['1','2'], ['3','4']] и throughPins: ['1','2'].
function normalizePinGroups(raw) {
  if (!raw) return [];
  if (!Array.isArray(raw)) {
    const single = [String(raw)].filter(Boolean);
    return single.length >= 2 ? [single] : [];
  }
  const nested = raw.some((item) => Array.isArray(item));
  const groups = nested ? raw : [raw];
  return groups
    .map((group) => (Array.isArray(group) ? group : [group])
      .map((name) => String(name))
      .filter((name) => name !== ''))
    .filter((group) => group.length >= 2);
}

function makeDef(base) {
  const vb = normalizeVB(base.vb);
  const pinGroups = normalizePinGroups(base.pinGroups || base.throughPins);
  const openElements = base.elements || parseSVGToElements(base.draw ? base.draw({ closed: false }) : '');
  const closedElements = base.draw
    ? parseSVGToElements(base.draw({ closed: true }))
    : openElements;

  // Источник истины для выводов — pins. Для старых символов с одними
  // terminals имена генерируются автоматически: 1, 2, 3, ...
  const sourcePins = Array.isArray(base.pins) && base.pins.length
    ? base.pins
    : (base.terminals || []).map((t, i) => ({ name: String(i + 1), x: t.x, y: t.y }));
  const pins = sourcePins.map((p, i) => ({
    name: String(p.name !== undefined && p.name !== null && p.name !== '' ? p.name : i + 1),
    x: Number(p.x) || 0,
    y: Number(p.y) || 0,
    // Миграция старых символов: смещение подписи в мировых осях
    labelDx: p.labelDx !== undefined && p.labelDx !== null && Number.isFinite(Number(p.labelDx))
      ? Number(p.labelDx)
      : 0,
    labelDy: p.labelDy !== undefined && p.labelDy !== null && Number.isFinite(Number(p.labelDy))
      ? Number(p.labelDy)
      : -12,
  }));
  const terminals = pins.map((p) => ({ x: p.x, y: p.y }));

  return {
    ...base,
    vb,
    elements: openElements,
    closedElements,
    terminals,
    pins,
    pinGroups,
    defaultBcoPrefix: base.defaultBcoPrefix || base.prefix || '',
    isCustom: !!base.isCustom,
    hasOverride: !!base.hasOverride,
  };
}

function registerCustom(cc) {
  const def = makeDef({
    type: cc.id,
    name: cc.name,
    prefix: cc.prefix || '',
    cat: cc.cat || 'custom',
    labelY: cc.labelY || 30,
    vb: cc.vb,
    elements: cc.elements || [],
    terminals: cc.terminals || [],
    pins: cc.pins || [],
    pinGroups: normalizePinGroups(cc.pinGroups || cc.throughPins),
    defaultBcoPrefix: cc.defaultBcoPrefix || '',
    isCustom: true,
    customId: cc.id,
  });
  registry.set(cc.id, def);
}

function applyOverride(type) {
  const orig = originals.get(type);
  const ov = overrides[type];
  if (!orig) return;
  if (!ov) {
    registry.set(type, orig);
    return;
  }
  registry.set(type, makeDef({
    ...orig,
    draw: undefined,
    name: ov.name || orig.name,
    prefix: ov.prefix !== undefined ? ov.prefix : orig.prefix,
    cat: ov.cat || orig.cat,
    labelY: ov.labelY !== undefined ? ov.labelY : orig.labelY,
    vb: ov.vb || orig.vb,
    elements: ov.elements || [],
    terminals: ov.terminals || [],
    pins: ov.pins || [],
    pinGroups: normalizePinGroups(ov.pinGroups || ov.throughPins || orig.pinGroups),
    defaultBcoPrefix: ov.defaultBcoPrefix || orig.defaultBcoPrefix || '',
    isCustom: false,
    hasOverride: true,
  }));
}

export function initComponentLibrary() {
  if (initialized) return;
  initialized = true;
  try {
    const raw = localStorage.getItem(STORAGE_CUSTOM);
    if (raw) customComps = JSON.parse(raw) || [];
  } catch (e) { customComps = []; }
  try {
    const raw = localStorage.getItem(STORAGE_OVERRIDES);
    if (raw) overrides = JSON.parse(raw) || {};
  } catch (e) { overrides = {}; }

  registry.clear();
  originals.clear();
  for (const [type, base] of Object.entries(BUILTIN_DEFS)) {
    const def = makeDef({ ...base, type, isCustom: false });
    originals.set(type, def);
    registry.set(type, def);
  }
  customComps.forEach(registerCustom);
  Object.keys(overrides).forEach(applyOverride);
  notify();
}

export function getDefinition(type) {
  return registry.get(type) || null;
}

export function getAllDefinitions() {
  return Array.from(registry.values());
}

export function getCustomComponents() {
  return customComps.map((c) => JSON.parse(JSON.stringify(c)));
}

export function getOverrides() {
  return JSON.parse(JSON.stringify(overrides));
}

export function getElements(type, closed = false) {
  const def = getDefinition(type);
  if (!def) return [];
  if (closed && def.closedElements && def.closedElements.length) return def.closedElements;
  return def.elements;
}

export function isCustom(type) {
  return !!getDefinition(type)?.isCustom;
}

export function isOverridden(type) {
  return !!getDefinition(type)?.hasOverride;
}

export function getTerminalWorldPosition(def, x, y, rotationDeg, index) {
  if (!def || !def.terminals[index]) return null;
  const t = def.terminals[index];
  const rad = ((rotationDeg || 0) * Math.PI) / 180;
  const cos = Math.cos(rad);
  const sin = Math.sin(rad);
  return {
    x: x + t.x * cos - t.y * sin,
    y: y + t.x * sin + t.y * cos,
  };
}

export function getPreviewSVG(type, options = {}) {
  const def = getDefinition(type);
  if (!def) return '';
  const vb = def.vb;
  const pad = options.padding || 4;
  const box = `${vb.x - pad} ${vb.y - pad} ${vb.w + pad * 2} ${vb.h + pad * 2}`;
  return `<svg viewBox="${box}" xmlns="http://www.w3.org/2000/svg">${elementsToSVG(def.elements)}</svg>`;
}

// ---------------------------------------------------------------------------
// Изменение библиотеки
// ---------------------------------------------------------------------------

function persistCustom() {
  try { localStorage.setItem(STORAGE_CUSTOM, JSON.stringify(customComps)); } catch (e) { /* ignore */ }
}

function persistOverrides() {
  try { localStorage.setItem(STORAGE_OVERRIDES, JSON.stringify(overrides)); } catch (e) { /* ignore */ }
}

export function createCustomComponent(data) {
  const id = `custom_${Date.now()}_${Math.floor(Math.random() * 1000)}`;
  const cc = {
    id,
    name: data.name || 'Мой компонент',
    prefix: data.prefix || 'X',
    cat: data.cat || 'custom',
    labelY: data.labelY !== undefined ? data.labelY : 30,
    vb: normalizeVB(data.vb),
    elements: JSON.parse(JSON.stringify(data.elements || [])),
    terminals: JSON.parse(JSON.stringify(data.terminals || [])),
    pins: JSON.parse(JSON.stringify(data.pins || [])),
    pinGroups: normalizePinGroups(data.pinGroups || data.throughPins),
    defaultBcoPrefix: data.defaultBcoPrefix || '',
  };
  customComps.push(cc);
  registerCustom(cc);
  persistCustom();
  notify();
  return id;
}

export function updateCustomComponent(id, data) {
  const cc = customComps.find((c) => c.id === id);
  if (!cc) return false;
  cc.name = data.name || cc.name;
  cc.prefix = data.prefix !== undefined ? data.prefix : cc.prefix;
  cc.cat = data.cat || cc.cat;
  cc.labelY = data.labelY !== undefined ? data.labelY : cc.labelY;
  cc.vb = normalizeVB(data.vb || cc.vb);
  cc.elements = JSON.parse(JSON.stringify(data.elements || []));
  cc.terminals = JSON.parse(JSON.stringify(data.terminals || []));
  cc.pins = JSON.parse(JSON.stringify(data.pins || []));
  cc.pinGroups = normalizePinGroups(data.pinGroups || data.throughPins);
  cc.defaultBcoPrefix = data.defaultBcoPrefix || '';
  registerCustom(cc);
  persistCustom();
  notify();
  return true;
}

export function deleteCustomComponent(id) {
  customComps = customComps.filter((c) => c.id !== id);
  registry.delete(id);
  persistCustom();
  notify();
}

export function saveBuiltinOverride(type, data) {
  if (!originals.get(type)) return false;
  overrides[type] = {
    name: data.name || originals.get(type).name,
    prefix: data.prefix !== undefined ? data.prefix : originals.get(type).prefix,
    cat: data.cat || originals.get(type).cat,
    labelY: data.labelY !== undefined ? data.labelY : originals.get(type).labelY,
    vb: normalizeVB(data.vb || originals.get(type).vb),
    elements: JSON.parse(JSON.stringify(data.elements || [])),
    terminals: JSON.parse(JSON.stringify(data.terminals || [])),
    pins: JSON.parse(JSON.stringify(data.pins || [])),
    pinGroups: normalizePinGroups(data.pinGroups || data.throughPins),
    defaultBcoPrefix: data.defaultBcoPrefix || originals.get(type).defaultBcoPrefix || '',
  };
  applyOverride(type);
  persistOverrides();
  notify();
  return true;
}

export function resetBuiltinOverride(type) {
  if (!overrides[type]) return false;
  delete overrides[type];
  applyOverride(type);
  persistOverrides();
  notify();
  return true;
}

// ---------------------------------------------------------------------------
// Снимок библиотеки (для экспорта/импорта проекта)
// ---------------------------------------------------------------------------

export function getLibrarySnapshot() {
  return {
    custom: getCustomComponents(),
    overrides: getOverrides(),
  };
}

export function restoreLibrarySnapshot(snapshot) {
  if (!snapshot) return;
  customComps = Array.isArray(snapshot.custom)
    ? JSON.parse(JSON.stringify(snapshot.custom))
    : [];
  overrides = snapshot.overrides && typeof snapshot.overrides === 'object'
    ? JSON.parse(JSON.stringify(snapshot.overrides))
    : {};
  // Перерегистрируем встроенные и пользовательские
  registry.clear();
  for (const [type, base] of Object.entries(BUILTIN_DEFS)) {
    const def = makeDef({ ...base, type, isCustom: false });
    originals.set(type, def);
    registry.set(type, def);
  }
  customComps.forEach(registerCustom);
  Object.keys(overrides).forEach(applyOverride);
  persistCustom();
  persistOverrides();
  notify();
}

// ---------------------------------------------------------------------------
// Утилита: следующий номер обозначения (R1, R2, ...)
// ---------------------------------------------------------------------------

export function nextLabelFor(type, existingLabels) {
  const def = getDefinition(type);
  if (!def || !def.prefix) return '';
  const used = new Set(existingLabels || []);
  let n = 1;
  while (used.has(def.prefix + n)) n++;
  return def.prefix + n;
}
