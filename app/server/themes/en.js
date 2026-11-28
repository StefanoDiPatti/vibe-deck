'use strict';

const EN = {
  'Sfondo': 'Background', 'dietro a tutto, barra in alto e in basso': 'behind everything, top and bottom bars',
  'Riquadri': 'Tiles', 'widget e pannelli': 'widgets and panels',
  'Pulsanti': 'Buttons', 'pulsanti e voci dei menu': 'buttons and menu items',
  'Bordi': 'Borders', 'bordi e separatori': 'borders and separators',
  'Testo': 'Text', 'testo principale': 'main text',
  'Testo secondario': 'Secondary text', 'titoli piccoli, dettagli': 'small titles, details',
  'Accento': 'Accent', 'pagina attiva, selezioni, barre': 'active page, selections, bars',
  'OK / acceso': 'OK / on', 'verde: connesso, in esecuzione': 'green: connected, running',
  'Attenzione': 'Warning', 'giallo/arancio: avvisi': 'yellow/orange: warnings',
  'Errore': 'Error', 'rosso: errori, muto, chiudi': 'red: errors, muted, close',
  'Predefinito': 'Default', 'Sottile': 'Thin', 'Stretto': 'Condensed', 'Con grazie': 'Serif',
  'Macchina da scrivere': 'Typewriter', 'Corsivo': 'Cursive', 'Informale': 'Casual',
  'Classico': 'Classic', 'Material': 'Material', 'Neon Elgato': 'Neon Elgato', 'Neo-brutalista': 'Neo-brutalist',
  'Nordico': 'Nordic', 'Dracula': 'Dracula', 'Foresta': 'Forest', 'Tramonto': 'Sunset', 'Solarizzato': 'Solarized',
  'Carta': 'Paper', 'Aurora': 'Aurora', 'Oceano': 'Ocean', 'Tramonto sfumato': 'Faded sunset',
  'Foresta di notte': 'Forest at night', 'Libro': 'Book', 'Terminale': 'Terminal'
};

function t(text) { return Object.prototype.hasOwnProperty.call(EN, text) ? EN[text] : text; }

function missing(list) {
  return list.filter(function (x) { return !Object.prototype.hasOwnProperty.call(EN, x); });
}

module.exports = { EN: EN, t: t, missing: missing };
