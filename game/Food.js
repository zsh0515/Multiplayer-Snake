/**
 * Food - 食物实体
 * 服务端管理食物生成和位置
 */
class Food {
  constructor(x, y, type = 'normal') {
    this.x = x;
    this.y = y;
    this.type = type; // 'normal' | 'super'(加速) | 'golden'(双倍分)
    this.id = `${x}_${y}_${Date.now()}`;
  }
}

module.exports = Food;
