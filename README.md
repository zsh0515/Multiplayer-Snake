# MultiPeo - 实时多人贪吃蛇对战游戏 🐍

基于 **Node.js + Express + Socket.io + Canvas** 的实时多人贪吃蛇对战游戏，支持 2-4 人联机。

## ✨ 特性

- **WebSocket 实时通信** — Socket.io 双向低延迟通信
- **服务端权威同步** — 防作弊，所有游戏逻辑在服务端计算
- **房间匹配系统** — 2人即刻匹配，最多等待10秒让更多人加入（最多4人）
- **Canvas 高性能渲染** — 60fps 客户端渲染，200×180 大地图
- **三种食物系统** — 普通(红) / 加速(绿) / 双倍分(橙)
- **内网穿透联机** — 支持 localtunnel 一键公网联机
- **移动端适配** — 支持触摸滑动和虚拟按键操控

## 🚀 快速开始

```bash
# 安装依赖
npm install

# 启动服务器
npm start

# 浏览器访问
# 本机: http://localhost:3000
# 多设备: http://你的局域网IP:3000
```

## 🌐 公网联机（可选）

```bash
# 终端1：启动游戏服务器
npm start

# 终端2：启动内网穿透
npm run tunnel
# 会输出一个公网 URL，发给朋友即可跨网络联机
```

## 🎮 操作

| 操作 | 键盘 | 移动端 |
|------|------|--------|
| 方向 | 方向键 / WASD | 触摸滑动 / 虚拟按键 |

## 📁 项目结构

```
server.js              # 服务端入口
game/
  ├── Game.js          # 游戏主逻辑（碰撞、食物、游戏循环）
  ├── Snake.js         # 蛇实体
  ├── Food.js          # 食物实体
  └── Room.js          # 房间匹配管理器
public/
  ├── index.html       # SPA 单页应用（大厅 + 游戏）
  ├── css/style.css    # 样式
  └── js/
      ├── app.js       # SPA 路由 + Socket 事件 + 大厅逻辑
      └── game.js      # GameClient 渲染类
tunnel.js              # 内网穿透启动脚本
```

## 📄 License

MIT
