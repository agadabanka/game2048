/**
 * 2048 — TypeScript IL game spec using @engine SDK.
 *
 * 4x4 sliding tile puzzle. AI uses expectimax-style heuristic
 * to choose optimal slide direction each turn.
 */

import { defineGame } from '@engine/core';
import {
  clearCanvas, drawRoundedRect, drawTextCell,
  drawHUD, drawGameOver, drawLabel,
} from '@engine/render';
import { drawTouchOverlay } from '@engine/touch';

// ── Constants ───────────────────────────────────────────────────────

const SIZE = 4;
const CELL = 90;
const GAP = 8;
const BOARD_PX = SIZE * CELL + (SIZE + 1) * GAP;
const MARGIN = 20;

const TILE_COLORS = {
  0: '#cdc1b4',
  2: '#eee4da', 4: '#ede0c8', 8: '#f2b179', 16: '#f59563',
  32: '#f67c5f', 64: '#f65e3b', 128: '#edcf72', 256: '#edcc61',
  512: '#edc850', 1024: '#edc53f', 2048: '#edc22e',
};
const TILE_TEXT_COLORS = { 2: '#776e65', 4: '#776e65' };

// ── Game Definition ─────────────────────────────────────────────────

const game = defineGame({
  display: {
    type: 'custom',
    width: SIZE,
    height: SIZE,
    cellSize: CELL,
    canvasWidth: BOARD_PX + MARGIN * 2 + 140,
    canvasHeight: BOARD_PX + MARGIN * 2 + 50,
    offsetX: MARGIN,
    offsetY: MARGIN + 40,
    background: '#faf8ef',
  },
  input: {
    restart: { keys: ['r', 'R'] },
  },
});

// ── Resources ───────────────────────────────────────────────────────

game.resource('state', {
  score: 0,
  gameOver: false,
  bestTile: 0,
  moveCount: 0,
});

game.resource('board', {
  grid: Array.from({ length: SIZE }, () => new Array(SIZE).fill(0)),
  spawned: false,
});

game.resource('_aiTimer', { elapsed: 0 });

// ── Spawn System ────────────────────────────────────────────────────

game.system('spawn', function spawnSystem(world, _dt) {
  const board = world.getResource('board');
  if (board.spawned) return;
  board.spawned = true;
  addRandomTile(board.grid);
  addRandomTile(board.grid);
});

// ── AI System ───────────────────────────────────────────────────────

const AI_DELAY = 200;
const DIRS = ['up', 'down', 'left', 'right'];

game.system('ai', function aiSystem(world, dt) {
  const state = world.getResource('state');
  if (state.gameOver) return;

  const timer = world.getResource('_aiTimer');
  timer.elapsed += dt;
  if (timer.elapsed < AI_DELAY) return;
  timer.elapsed = 0;

  const board = world.getResource('board');

  // Try all 4 directions, pick the one with best heuristic score
  let bestDir = null;
  let bestScore = -Infinity;

  for (const dir of DIRS) {
    const testGrid = board.grid.map(r => [...r]);
    const result = slideGrid(testGrid, dir);
    if (!result.moved) continue;

    const score = evaluateGrid(testGrid) + result.points * 2;
    if (score > bestScore) {
      bestScore = score;
      bestDir = dir;
    }
  }

  if (!bestDir) {
    state.gameOver = true;
    return;
  }

  const result = slideGrid(board.grid, bestDir);
  state.score += result.points;
  state.moveCount++;

  // Update best tile
  for (let r = 0; r < SIZE; r++) {
    for (let c = 0; c < SIZE; c++) {
      if (board.grid[r][c] > state.bestTile) state.bestTile = board.grid[r][c];
    }
  }

  // Add new tile
  addRandomTile(board.grid);

  // Check game over
  if (!canMove(board.grid)) {
    state.gameOver = true;
  }
});

// ── Grid Logic ──────────────────────────────────────────────────────

function addRandomTile(grid) {
  const empty = [];
  for (let r = 0; r < SIZE; r++) {
    for (let c = 0; c < SIZE; c++) {
      if (grid[r][c] === 0) empty.push([r, c]);
    }
  }
  if (empty.length === 0) return;
  const [r, c] = empty[Math.floor(Math.random() * empty.length)];
  grid[r][c] = Math.random() < 0.9 ? 2 : 4;
}

function slideRow(row) {
  const filtered = row.filter(v => v !== 0);
  let points = 0;
  const result = [];
  for (let i = 0; i < filtered.length; i++) {
    if (i + 1 < filtered.length && filtered[i] === filtered[i + 1]) {
      result.push(filtered[i] * 2);
      points += filtered[i] * 2;
      i++;
    } else {
      result.push(filtered[i]);
    }
  }
  while (result.length < SIZE) result.push(0);
  return { result, points };
}

function slideGrid(grid, dir) {
  let totalPoints = 0;
  let moved = false;

  if (dir === 'left') {
    for (let r = 0; r < SIZE; r++) {
      const old = [...grid[r]];
      const { result, points } = slideRow(grid[r]);
      grid[r] = result;
      totalPoints += points;
      if (old.some((v, i) => v !== result[i])) moved = true;
    }
  } else if (dir === 'right') {
    for (let r = 0; r < SIZE; r++) {
      const old = [...grid[r]];
      const { result, points } = slideRow([...grid[r]].reverse());
      grid[r] = result.reverse();
      totalPoints += points;
      if (old.some((v, i) => v !== grid[r][i])) moved = true;
    }
  } else if (dir === 'up') {
    for (let c = 0; c < SIZE; c++) {
      const col = [];
      for (let r = 0; r < SIZE; r++) col.push(grid[r][c]);
      const old = [...col];
      const { result, points } = slideRow(col);
      for (let r = 0; r < SIZE; r++) grid[r][c] = result[r];
      totalPoints += points;
      if (old.some((v, i) => v !== result[i])) moved = true;
    }
  } else if (dir === 'down') {
    for (let c = 0; c < SIZE; c++) {
      const col = [];
      for (let r = 0; r < SIZE; r++) col.push(grid[r][c]);
      const old = [...col];
      const { result, points } = slideRow([...col].reverse());
      const reversed = result.reverse();
      for (let r = 0; r < SIZE; r++) grid[r][c] = reversed[r];
      totalPoints += points;
      if (old.some((v, i) => v !== reversed[i])) moved = true;
    }
  }

  return { moved, points: totalPoints };
}

function canMove(grid) {
  for (let r = 0; r < SIZE; r++) {
    for (let c = 0; c < SIZE; c++) {
      if (grid[r][c] === 0) return true;
      if (c + 1 < SIZE && grid[r][c] === grid[r][c + 1]) return true;
      if (r + 1 < SIZE && grid[r][c] === grid[r + 1][c]) return true;
    }
  }
  return false;
}

// AI Heuristic: corner strategy + monotonicity + empty cells
function evaluateGrid(grid) {
  let score = 0;
  let empty = 0;
  let maxTile = 0;

  // Weights: prefer high values in corners
  const weights = [
    [15, 10, 7, 5],
    [10, 8, 5, 3],
    [7, 5, 3, 1],
    [5, 3, 1, 0],
  ];

  for (let r = 0; r < SIZE; r++) {
    for (let c = 0; c < SIZE; c++) {
      const v = grid[r][c];
      if (v === 0) { empty++; continue; }
      if (v > maxTile) maxTile = v;
      score += v * weights[r][c];
    }
  }

  // Monotonicity bonus
  for (let r = 0; r < SIZE; r++) {
    let mono = true;
    for (let c = 1; c < SIZE; c++) {
      if (grid[r][c] > grid[r][c - 1] && grid[r][c - 1] !== 0) { mono = false; break; }
    }
    if (mono) score += 50;
  }

  score += empty * 20;
  score += Math.log2(maxTile || 1) * 10;

  return score;
}

// ── Render System ───────────────────────────────────────────────────

game.system('render', function renderSystem(world, _dt) {
  const renderer = world.getResource('renderer');
  if (!renderer) return;

  const { ctx } = renderer;
  const state = world.getResource('state');
  const board = world.getResource('board');
  const ox = MARGIN;
  const oy = MARGIN + 40;

  clearCanvas(ctx, '#faf8ef');

  // Title and score
  drawLabel(ctx, '2048', ox, oy - 15, { color: '#776e65', fontSize: 28 });
  drawLabel(ctx, `Score: ${state.score}`, ox + 120, oy - 15, { color: '#bbada0', fontSize: 16 });

  // Board background
  drawRoundedRect(ctx, ox, oy, BOARD_PX, BOARD_PX, 8, '#bbada0');

  // Tiles
  for (let r = 0; r < SIZE; r++) {
    for (let c = 0; c < SIZE; c++) {
      const v = board.grid[r][c];
      const tx = ox + GAP + c * (CELL + GAP);
      const ty = oy + GAP + r * (CELL + GAP);
      const bgColor = TILE_COLORS[v] || (v > 2048 ? '#3c3a32' : '#cdc1b4');
      const textColor = TILE_TEXT_COLORS[v] || '#f9f6f2';

      drawRoundedRect(ctx, tx, ty, CELL, CELL, 4, bgColor);

      if (v > 0) {
        const fontSize = v >= 1024 ? 28 : v >= 128 ? 32 : 38;
        drawTextCell(ctx, String(v), tx, ty, CELL, CELL, {
          color: textColor,
          fontSize,
          fontWeight: 'bold',
        });
      }
    }
  }

  // HUD on the right
  const hudX = ox + BOARD_PX + 15;
  ctx.font = '13px monospace';
  ctx.fillStyle = '#776e65';
  ctx.fillText(`Best: ${state.bestTile}`, hudX, oy + 30);
  ctx.fillText(`Moves: ${state.moveCount}`, hudX, oy + 50);

  if (state.gameOver) {
    drawGameOver(ctx, ox, oy, BOARD_PX, BOARD_PX, {
      title: state.bestTile >= 2048 ? 'YOU WIN!' : 'GAME OVER',
      titleColor: state.bestTile >= 2048 ? '#edc22e' : '#776e65',
      subtitle: `Score: ${state.score} | Press R`,
    });
  }

  drawTouchOverlay(ctx, ctx.canvas.width, ctx.canvas.height);
});

export default game;
