export const dragItems = Object.freeze([
  {
    type: 'wire',
    label: 'Провод',
    color: '#0f172a',
    width: 64,
    height: 64,
    svg: `<svg width="64" height="64" viewBox="0 0 64 64">
      <line x1="12" y1="32" x2="52" y2="32" stroke="#0f172a" stroke-width="3" stroke-linecap="round"/>
      <circle cx="12" cy="32" r="3" fill="#0f172a"/>
      <circle cx="52" cy="32" r="3" fill="#0f172a"/>
    </svg>`
  },
  {
    type: 'switch',
    label: 'Рубильник',
    color: '#0f172a',
    width: 64,
    height: 64,
    svg: `<svg width="64" height="64" viewBox="0 0 64 64">
      <line x1="12" y1="32" x2="22" y2="32" stroke="#0f172a" stroke-width="3" stroke-linecap="round"/>
      <circle cx="22" cy="32" r="3" fill="#0f172a"/>
      <circle cx="42" cy="32" r="3" fill="#0f172a"/>
      <line x1="42" y1="32" x2="52" y2="32" stroke="#0f172a" stroke-width="3" stroke-linecap="round"/>
      <line x1="22" y1="32" x2="40" y2="20" stroke="#0f172a" stroke-width="3" stroke-linecap="round"/>
    </svg>`
  }
]);
