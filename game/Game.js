/**
 * Game - 游戏主逻辑（服务端权威）
 * 管理游戏状态、碰撞检测、食物生成
 */
const Snake = require('./Snake');
const Food = require('./Food');

const CONFIG = {
  MAP_WIDTH: 200,
  MAP_HEIGHT: 180,
  TICK_RATE: 10,        // 大地图加速 tick
  MAX_FOOD: 80,         // 大地图更多食物
  FOOD_SPAWN_INTERVAL: 2, // 更快生成食物
  PLAYER_COLORS: ['#00ff88', '#ff6b6b', '#4ecdc4', '#ffd93d', '#6c5ce7', '#fd79a8'],
  INITIAL_LENGTH: 3,
  SUPER_FOOD_CHANCE: 0.15,
  GOLDEN_FOOD_CHANCE: 0.08,
  BOOST_DURATION: 50,       // ticks
  DOUBLE_SCORE_DURATION: 80, // ticks
  WAIT_EXTRA_TIME: 10       // 匹配后等待额外玩家的时间（秒）
};

class Game {
  constructor(roomId, io) {
    this.roomId = roomId;
    this.io = io;
    this.snakes = new Map();
    this.foods = [];
    this.tick = 0;
    this.running = false;
    this.gameOver = false;
    this.winner = null;
    this.intervalId = null;
    this.foodSpawnCounter = 0;
    this.onGameOver = null; // 回调：Game -> Room 通知游戏结束
  }

  addPlayer(socketId, name) {
    const index = this.snakes.size;
    const color = CONFIG.PLAYER_COLORS[index % CONFIG.PLAYER_COLORS.length];

    // 根据玩家数量分配起始位置（四角分散）
    const positions = [
      { x: 10, y: 10, dir: 'right' },
      { x: CONFIG.MAP_WIDTH - 11, y: CONFIG.MAP_HEIGHT - 11, dir: 'left' },
      { x: CONFIG.MAP_WIDTH - 11, y: 10, dir: 'down' },
      { x: 10, y: CONFIG.MAP_HEIGHT - 11, dir: 'up' }
    ];

    const pos = positions[index % positions.length];
    const snake = new Snake(socketId, name, color, pos.x, pos.y, pos.dir);
    this.snakes.set(socketId, snake);
    return snake.serialize();
  }

  removePlayer(socketId) {
    this.snakes.delete(socketId);
  }

  start() {
    if (this.running) return;
    this.running = true;

    // 初始食物
    for (let i = 0; i < CONFIG.MAX_FOOD; i++) {
      this.spawnFood();
    }

    const interval = 1000 / CONFIG.TICK_RATE;
    this.intervalId = setInterval(() => this.gameTick(), interval);
  }

  stop() {
    this.running = false;
    if (this.intervalId) {
      clearInterval(this.intervalId);
      this.intervalId = null;
    }
  }

  gameTick() {
    if (!this.running || this.gameOver) return;
    this.tick++;

    // 更新所有蛇
    for (const [id, snake] of this.snakes) {
      snake.update(CONFIG.MAP_WIDTH, CONFIG.MAP_HEIGHT);
    }

    // 碰撞检测
    this.checkCollisions();

    // 食物检测
    this.checkFoodPickup();

    // 生成食物
    this.foodSpawnCounter++;
    if (this.foodSpawnCounter >= CONFIG.FOOD_SPAWN_INTERVAL * CONFIG.TICK_RATE) {
      this.foodSpawnCounter = 0;
      if (this.foods.length < CONFIG.MAX_FOOD) {
        this.spawnFood();
      }
    }

    // 检查游戏结束
    this.checkGameOver();

    // 广播状态
    this.broadcastState();
  }

  checkCollisions() {
    const aliveSnakes = [...this.snakes.values()].filter(s => s.alive);

    for (const snake of aliveSnakes) {
      const head = snake.getHead();

      // 自撞检测
      if (snake.occupies(head.x, head.y, true)) {
        this.killSnake(snake, null);
        continue;
      }

      // 撞其他蛇
      for (const other of aliveSnakes) {
        if (other.id === snake.id) continue;

        // 撞头（同时撞）
        if (other.getHead().x === head.x && other.getHead().y === head.y) {
          // 短的死
          if (snake.segments.length <= other.segments.length) {
            this.killSnake(snake, other);
          }
          if (other.segments.length <= snake.segments.length) {
            this.killSnake(other, snake);
          }
          continue;
        }

        // 撞身体
        if (other.occupies(head.x, head.y, false)) {
          this.killSnake(snake, other);
          break;
        }
      }
    }
  }

  killSnake(snake, killer) {
    snake.alive = false;

    // 蛇身变成食物
    for (let i = 0; i < snake.segments.length; i += 2) {
      if (this.foods.length < CONFIG.MAX_FOOD * 2) {
        this.foods.push(new Food(snake.segments[i].x, snake.segments[i].y, 'normal'));
      }
    }

    if (killer) {
      killer.killCount++;
      killer.addScore(50);
    }
  }

  checkFoodPickup() {
    for (const [id, snake] of this.snakes) {
      if (!snake.alive) continue;
      const head = snake.getHead();

      for (let i = this.foods.length - 1; i >= 0; i--) {
        const food = this.foods[i];
        if (food.x === head.x && food.y === head.y) {
          // 吃到食物
          this.foods.splice(i, 1);

          switch (food.type) {
            case 'normal':
              snake.addScore(10);
              snake.grow += 1;
              break;
            case 'super':
              snake.addScore(15);
              snake.grow += 2;
              snake.boost = true;
              snake.boostTimer = CONFIG.BOOST_DURATION;
              break;
            case 'golden':
              snake.addScore(25);
              snake.grow += 1;
              snake.doubleScore = true;
              snake.doubleScoreTimer = CONFIG.DOUBLE_SCORE_DURATION;
              break;
          }
        }
      }
    }
  }

  spawnFood() {
    let x, y;
    let attempts = 0;

    do {
      x = Math.floor(Math.random() * CONFIG.MAP_WIDTH);
      y = Math.floor(Math.random() * CONFIG.MAP_HEIGHT);
      attempts++;
    } while (this.isOccupied(x, y) && attempts < 100);

    if (attempts >= 100) return;

    // 随机食物类型
    let type = 'normal';
    const rand = Math.random();
    if (rand < CONFIG.GOLDEN_FOOD_CHANCE) {
      type = 'golden';
    } else if (rand < CONFIG.GOLDEN_FOOD_CHANCE + CONFIG.SUPER_FOOD_CHANCE) {
      type = 'super';
    }

    this.foods.push(new Food(x, y, type));
  }

  isOccupied(x, y) {
    for (const snake of this.snakes.values()) {
      if (snake.occupies(x, y)) return true;
    }
    return this.foods.some(f => f.x === x && f.y === y);
  }

  checkGameOver() {
    const aliveSnakes = [...this.snakes.values()].filter(s => s.alive);

    if (aliveSnakes.length <= 1 && this.snakes.size > 1) {
      this.gameOver = true;
      this.winner = aliveSnakes[0] || null;
      this.running = false;
      clearInterval(this.intervalId);

      this.io.to(this.roomId).emit('gameOver', {
        winner: this.winner ? this.winner.serialize() : null,
        scores: [...this.snakes.values()].map(s => ({
          id: s.id,
          name: s.name,
          score: s.score,
          killCount: s.killCount,
          alive: s.alive
        }))
      });

      // 5秒后通知 Room 清理
      setTimeout(() => {
        this.stop();
        if (this.onGameOver) this.onGameOver();
      }, 5000);
    }

    // 只剩一人且开始时就一人
    if (this.snakes.size <= 1 && aliveSnakes.length === 0) {
      this.gameOver = true;
      this.running = false;
      clearInterval(this.intervalId);
    }
  }

  handleDirection(socketId, direction) {
    const snake = this.snakes.get(socketId);
    if (snake && snake.alive) {
      snake.setDirection(direction);
    }
  }

  broadcastState() {
    const state = {
      tick: this.tick,
      snakes: [...this.snakes.values()].map(s => s.serialize()),
      foods: this.foods.map(f => ({ x: f.x, y: f.y, type: f.type, id: f.id })),
      mapWidth: CONFIG.MAP_WIDTH,
      mapHeight: CONFIG.MAP_HEIGHT
    };

    this.io.to(this.roomId).emit('gameState', state);
  }

  getState() {
    return {
      roomId: this.roomId,
      tick: this.tick,
      running: this.running,
      gameOver: this.gameOver,
      snakes: [...this.snakes.values()].map(s => s.serialize()),
      foods: this.foods.map(f => ({ x: f.x, y: f.y, type: f.type, id: f.id })),
      playerCount: this.snakes.size,
      mapWidth: CONFIG.MAP_WIDTH,
      mapHeight: CONFIG.MAP_HEIGHT
    };
  }
}

module.exports = { Game, CONFIG };
