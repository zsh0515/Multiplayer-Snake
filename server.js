/**
 * MultiPeo - 多人贪吃蛇对战
 * 服务端入口：Express + Socket.io
 */
const express = require('express');
const http = require('http');
const { Server } = require('socket.io');
const path = require('path');

const RoomManager = require('./game/Room');

const app = express();
const server = http.createServer(app);
const io = new Server(server, {
  cors: { origin: '*' }
});

// 静态文件
app.use(express.static(path.join(__dirname, 'public')));

// 房间管理器
const roomManager = new RoomManager(io);

// API 路由
app.get('/api/stats', (req, res) => {
  res.json({
    online: io.engine.clientsCount,
    ...roomManager.getStats()
  });
});

// Socket.io 连接
io.on('connection', (socket) => {
  console.log(`[连接] ${socket.id} 已连接`);

  // 设置玩家名称
  let playerName = `玩家${Math.floor(Math.random() * 9000) + 1000}`;

  socket.on('setName', (name) => {
    playerName = String(name).slice(0, 12) || playerName;
    console.log(`[改名] ${socket.id} -> ${playerName}`);
  });

  // 加入匹配队列
  socket.on('joinQueue', () => {
    const result = roomManager.joinQueue(socket.id, playerName);
    socket.emit('queueJoined', result);
    console.log(`[匹配] ${playerName} 加入队列 (队列: ${result.position})`);
  });

  // 离开匹配队列
  socket.on('leaveQueue', () => {
    const result = roomManager.leaveQueue(socket.id);
    socket.emit('queueLeft', result);
    console.log(`[匹配] ${playerName} 离开队列`);
  });

  // 离开房间（游戏结束或等待中返回大厅）
  socket.on('leaveRoom', () => {
    roomManager._removeFromRoom(socket.id);
    socket.emit('queueLeft', { message: '已离开房间' });
    console.log(`[房间] ${playerName} 离开房间`);
  });

  // 方向控制
  socket.on('direction', (dir) => {
    const validDirs = ['up', 'down', 'left', 'right'];
    if (validDirs.includes(dir)) {
      roomManager.handleDirection(socket.id, dir);
    }
  });

  // 聊天消息
  socket.on('chat', (msg) => {
    const roomId = roomManager.playerRoom.get(socket.id);
    if (roomId) {
      const text = String(msg).slice(0, 100);
      io.to(roomId).emit('chat', {
        from: playerName,
        text,
        time: Date.now()
      });
    }
  });

  // 断开连接
  socket.on('disconnect', () => {
    console.log(`[断开] ${playerName} (${socket.id})`);
    roomManager.handleDisconnect(socket.id);
  });
});

const PORT = process.env.PORT || 3000;
const HOST = '0.0.0.0'; // 监听所有网络接口，允许局域网访问

server.listen(PORT, HOST, () => {
  // 获取本机局域网 IP
  const nets = require('os').networkInterfaces();
  let localIP = '127.0.0.1';
  for (const name of Object.keys(nets)) {
    for (const net of nets[name]) {
      if (net.family === 'IPv4' && !net.internal) {
        localIP = net.address;
      }
    }
  }
  console.log(`\n🎮 MultiPeo 多人贪吃蛇对战服务器`);
  console.log(`🚀 本机访问: http://localhost:${PORT}`);
  console.log(`📡 局域网访问: http://${localIP}:${PORT}`);
  console.log(`📡 让同 WiFi 设备访问上面的局域网地址即可联机\n`);
});
