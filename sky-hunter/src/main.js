// src/main.js — Entry point
import { Game } from './game.js';

window.addEventListener('DOMContentLoaded', () => {
  const canvas = document.getElementById('game-canvas');
  const game = new Game(canvas);

  document.getElementById('play-btn').addEventListener('click', () => {
    game.start();
  });

  document.getElementById('restart-btn').addEventListener('click', () => {
    game.restart();
  });
});
