/**
 * Snake - 蛇实体
 * 服务端权威控制，客户端仅渲染
 */
class Snake {
  constructor(id, name, color, startX, startY, direction = 'right') {
    this.id = id;
    this.name = name;
    this.color = color;
    this.segments = []; // [{x, y}, ...]
    this.direction = direction;
    this.nextDirection = direction;
    this.speed = 1;
    this.score = 0;
    this.alive = true;
    this.grow = 0;
    this.boost = false; // 加速状态
    this.boostTimer = 0;
    this.doubleScore = false;
    this.doubleScoreTimer = 0;
    this.killCount = 0;

    // 初始化蛇身（3节）
    for (let i = 0; i < 3; i++) {
      this.segments.push({
        x: startX - i * directionToDelta(direction).dx,
        y: startY - i * directionToDelta(direction).dy
      });
    }
  }

  setDirection(dir) {
    const opposites = { up: 'down', down: 'up', left: 'right', right: 'left' };
    if (opposites[dir] !== this.direction) {
      this.nextDirection = dir;
    }
  }

  update(mapWidth, mapHeight) {
    if (!this.alive) return;

    this.direction = this.nextDirection;
    const delta = directionToDelta(this.direction);
    const head = this.segments[0];

    const newHead = {
      x: head.x + delta.dx,
      y: head.y + delta.dy
    };

    // 穿墙
    newHead.x = ((newHead.x % mapWidth) + mapWidth) % mapWidth;
    newHead.y = ((newHead.y % mapHeight) + mapHeight) % mapHeight;

    this.segments.unshift(newHead);

    if (this.grow > 0) {
      this.grow--;
    } else {
      this.segments.pop();
    }

    // 更新 buff 计时器
    if (this.boostTimer > 0) {
      this.boostTimer--;
      if (this.boostTimer <= 0) this.boost = false;
    }
    if (this.doubleScoreTimer > 0) {
      this.doubleScoreTimer--;
      if (this.doubleScoreTimer <= 0) this.doubleScore = false;
    }
  }

  addScore(points) {
    this.score += this.doubleScore ? points * 2 : points;
  }

  getHead() {
    return this.segments[0];
  }

  occupies(x, y, skipHead = false) {
    const start = skipHead ? 1 : 0;
    for (let i = start; i < this.segments.length; i++) {
      if (this.segments[i].x === x && this.segments[i].y === y) {
        return true;
      }
    }
    return false;
  }

  serialize() {
    return {
      id: this.id,
      name: this.name,
      color: this.color,
      segments: this.segments,
      direction: this.direction,
      score: this.score,
      alive: this.alive,
      boost: this.boost,
      doubleScore: this.doubleScore,
      killCount: this.killCount,
      length: this.segments.length
    };
  }
}

function directionToDelta(dir) {
  const map = {
    up: { dx: 0, dy: -1 },
    down: { dx: 0, dy: 1 },
    left: { dx: -1, dy: 0 },
    right: { dx: 1, dy: 0 }
  };
  return map[dir] || { dx: 1, dy: 0 };
}

module.exports = Snake;
