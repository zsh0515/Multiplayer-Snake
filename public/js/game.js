/**
 * 客户端游戏逻辑
 * Canvas 渲染 + 输入处理 + 状态同步
 */

class GameClient {
  constructor(canvas) {
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d');
    this.cellSize = 4;
    this.mapWidth = 200;
    this.mapHeight = 180;
    this.snakes = [];
    this.foods = [];
    this.lastState = null;
    this.direction = 'right';
    this.myId = null;
    this.gameOver = false;
    this.animFrame = null;

    // 颜色配置
    this.foodColors = {
      normal: '#ff4757',
      super: '#2ed573',
      golden: '#ffa502'
    };

    // 动画
    this.particles = [];
    this.gridOpacity = 0.08;

    this.resize();
    window.addEventListener('resize', () => this.resize());
  }

  resize() {
    // 全屏 canvas
    const maxWidth = window.innerWidth - 20;
    const maxHeight = window.innerHeight - 20;

    const cellW = Math.floor(maxWidth / this.mapWidth);
    const cellH = Math.floor(maxHeight / this.mapHeight);
    this.cellSize = Math.max(4, Math.min(cellW, cellH));

    this.canvas.width = this.mapWidth * this.cellSize;
    this.canvas.height = this.mapHeight * this.cellSize;
  }

  setMyId(id) {
    this.myId = id;
  }

  setDirection(dir) {
    this.direction = dir;
  }

  updateState(state) {
    this.snakes = state.snakes;
    this.foods = state.foods;
    this.mapWidth = state.mapWidth;
    this.mapHeight = state.mapHeight;

    // 检测食物被吃 → 粒子效果
    if (this.lastState) {
      const oldFoods = new Set(this.lastState.foods.map(f => f.id));
      for (const food of state.foods) {
        if (!oldFoods.has(food.id)) continue;
      }
    }

    this.lastState = state;
  }

  render() {
    const ctx = this.ctx;
    const cs = this.cellSize;
    const w = this.canvas.width;
    const h = this.canvas.height;

    // 背景
    ctx.fillStyle = '#0a0e17';
    ctx.fillRect(0, 0, w, h);

    // 网格（大地图只画粗网格，小地图画细网格）
    const gridStep = cs >= 10 ? 1 : 10;
    ctx.strokeStyle = `rgba(255, 255, 255, ${cs >= 10 ? this.gridOpacity : 0.04})`;
    ctx.lineWidth = cs >= 10 ? 0.5 : 0.3;
    ctx.beginPath();
    for (let x = 0; x <= this.mapWidth; x += gridStep) {
      ctx.moveTo(x * cs, 0);
      ctx.lineTo(x * cs, h);
    }
    for (let y = 0; y <= this.mapHeight; y += gridStep) {
      ctx.moveTo(0, y * cs);
      ctx.lineTo(w, y * cs);
    }
    ctx.stroke();

    // 食物
    for (const food of this.foods) {
      this.drawFood(food, cs);
    }

    // 蛇
    for (const snake of this.snakes) {
      if (snake.segments.length === 0) continue;
      this.drawSnake(snake, cs);
    }

    // 粒子效果
    this.updateParticles(ctx);

    // 游戏结束遮罩
    if (this.gameOver) {
      ctx.fillStyle = 'rgba(0, 0, 0, 0.6)';
      ctx.fillRect(0, 0, w, h);
      ctx.fillStyle = '#fff';
      ctx.font = 'bold 36px monospace';
      ctx.textAlign = 'center';
      ctx.fillText('GAME OVER', w / 2, h / 2);
    }

    this.animFrame = requestAnimationFrame(() => this.render());
  }

  drawFood(food, cs) {
    const ctx = this.ctx;
    const cx = food.x * cs + cs / 2;
    const cy = food.y * cs + cs / 2;
    const r = cs * 0.35;
    const color = this.foodColors[food.type] || this.foodColors.normal;

    // 光晕
    const glow = ctx.createRadialGradient(cx, cy, 0, cx, cy, cs * 0.8);
    glow.addColorStop(0, color + '40');
    glow.addColorStop(1, 'transparent');
    ctx.fillStyle = glow;
    ctx.fillRect(food.x * cs - cs * 0.3, food.y * cs - cs * 0.3, cs * 1.6, cs * 1.6);

    // 食物本体
    ctx.fillStyle = color;
    ctx.beginPath();
    ctx.arc(cx, cy, r, 0, Math.PI * 2);
    ctx.fill();

    // 高光
    ctx.fillStyle = 'rgba(255,255,255,0.6)';
    ctx.beginPath();
    ctx.arc(cx - r * 0.3, cy - r * 0.3, r * 0.25, 0, Math.PI * 2);
    ctx.fill();
  }

  drawSnake(snake, cs) {
    const ctx = this.ctx;
    const segs = snake.segments;
    const isMe = snake.id === this.myId;
    const baseColor = snake.color;

    for (let i = segs.length - 1; i >= 0; i--) {
      const seg = segs[i];
      const x = seg.x * cs;
      const y = seg.y * cs;
      const progress = 1 - (i / segs.length);

      // 身体渐变：尾部暗，头部亮
      const alpha = 0.4 + progress * 0.6;
      ctx.globalAlpha = snake.alive ? alpha : 0.3;
      ctx.fillStyle = baseColor;

      const padding = i === 0 ? 0.5 : 1.5;
      const radius = i === 0 ? cs * 0.35 : cs * 0.25;

      // 圆角矩形
      this.roundRect(ctx, x + padding, y + padding, cs - padding * 2, cs - padding * 2, radius);
      ctx.fill();

      // 加速特效
      if (snake.boost && snake.alive) {
        ctx.fillStyle = 'rgba(46, 213, 115, 0.3)';
        this.roundRect(ctx, x + padding, y + padding, cs - padding * 2, cs - padding * 2, radius);
        ctx.fill();
      }

      // 双倍分特效
      if (snake.doubleScore && snake.alive) {
        ctx.fillStyle = 'rgba(255, 165, 2, 0.3)';
        this.roundRect(ctx, x + padding, y + padding, cs - padding * 2, cs - padding * 2, radius);
        ctx.fill();
      }
    }

    ctx.globalAlpha = 1;

    // 蛇头眼睛
    if (segs.length > 0 && snake.alive) {
      const head = segs[0];
      const hx = head.x * cs + cs / 2;
      const hy = head.y * cs + cs / 2;
      const eyeSize = cs * 0.12;
      const dir = snake.direction;

      let eyeOffsets;
      switch (dir) {
        case 'up':    eyeOffsets = [[-0.2, -0.15], [0.2, -0.15]]; break;
        case 'down':  eyeOffsets = [[-0.2, 0.15], [0.2, 0.15]]; break;
        case 'left':  eyeOffsets = [[-0.15, -0.2], [-0.15, 0.2]]; break;
        case 'right': eyeOffsets = [[0.15, -0.2], [0.15, 0.2]]; break;
      }

      ctx.fillStyle = '#fff';
      for (const [ox, oy] of eyeOffsets) {
        ctx.beginPath();
        ctx.arc(hx + ox * cs, hy + oy * cs, eyeSize, 0, Math.PI * 2);
        ctx.fill();
      }

      // 玩家标识
      if (isMe) {
        ctx.strokeStyle = '#fff';
        ctx.lineWidth = 1.5;
        ctx.beginPath();
        ctx.arc(hx, hy, cs * 0.55, 0, Math.PI * 2);
        ctx.stroke();
      }
    }

    // 死亡效果
    if (!snake.alive) {
      const head = segs[0];
      if (head) {
        ctx.fillStyle = 'rgba(255,71,87,0.8)';
        ctx.font = `${cs * 0.8}px monospace`;
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText('✕', head.x * cs + cs / 2, head.y * cs + cs / 2);
      }
    }
  }

  roundRect(ctx, x, y, w, h, r) {
    r = Math.min(r, w / 2, h / 2);
    ctx.beginPath();
    ctx.moveTo(x + r, y);
    ctx.arcTo(x + w, y, x + w, y + h, r);
    ctx.arcTo(x + w, y + h, x, y + h, r);
    ctx.arcTo(x, y + h, x, y, r);
    ctx.arcTo(x, y, x + w, y, r);
    ctx.closePath();
  }

  addParticle(x, y, color) {
    for (let i = 0; i < 6; i++) {
      this.particles.push({
        x, y,
        vx: (Math.random() - 0.5) * 4,
        vy: (Math.random() - 0.5) * 4,
        life: 1,
        color,
        size: 2 + Math.random() * 3
      });
    }
  }

  updateParticles(ctx) {
    for (let i = this.particles.length - 1; i >= 0; i--) {
      const p = this.particles[i];
      p.x += p.vx;
      p.y += p.vy;
      p.life -= 0.03;
      p.size *= 0.97;

      if (p.life <= 0) {
        this.particles.splice(i, 1);
        continue;
      }

      ctx.globalAlpha = p.life;
      ctx.fillStyle = p.color;
      ctx.beginPath();
      ctx.arc(p.x, p.y, p.size, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.globalAlpha = 1;
  }

  stop() {
    if (this.animFrame) {
      cancelAnimationFrame(this.animFrame);
      this.animFrame = null;
    }
  }
}


