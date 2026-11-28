'use strict';

const FONTS = [
  { id: 'default', name: 'Predefinito', stack: '' },
  { id: 'light', name: 'Sottile', stack: '"Roboto Light", sans-serif-light, "Droid Sans", sans-serif' },
  { id: 'condensed', name: 'Stretto', stack: '"Roboto Condensed", sans-serif-condensed, "Arial Narrow", sans-serif' },
  { id: 'serif', name: 'Con grazie', stack: '"Droid Serif", Georgia, "Times New Roman", serif' },
  { id: 'mono', name: 'Macchina da scrivere', stack: '"Droid Sans Mono", Consolas, "Courier New", monospace' },
  { id: 'hand', name: 'Corsivo', stack: '"Dancing Script", "Comic Sans MS", cursive' },
  { id: 'casual', name: 'Informale', stack: '"Coming Soon", "Comic Sans MS", casual, cursive' }
];
const CUSTOM_ID = 'custom';
const FALLBACK = 'Roboto, "Droid Sans", "Segoe UI", Arial, sans-serif';

function find(id) { return FONTS.filter(function (f) { return f.id === id; })[0] || null; }

module.exports = { FONTS: FONTS, CUSTOM_ID: CUSTOM_ID, FALLBACK: FALLBACK, find: find };
