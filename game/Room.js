/**
 * Room - 房间管理
 * 处理玩家匹配和房间生命周期
 * 匹配策略：2人即刻匹配，进入房间后等待额外玩家加入（最多10秒）
 */
const { Game, CONFIG } = require('./Game');

const MAX_PLAYERS = 4;
const MIN_PLAYERS = 2;

class RoomManager {
  constructor(io) {
    this.io = io;
    this.rooms = new Map();     // roomId -> { game, players: Map, status }
    this.playerRoom = new Map(); // socketId -> roomId
    this.roomCounter = 0;
    this.waitingQueue = [];     // 等待匹配的玩家 [{ socketId, name }]
  }

  /**
   * 玩家加入匹配队列
   */
  joinQueue(socketId, name) {
    // 如果已在房间中，先离开
    const existingRoomId = this.playerRoom.get(socketId);
    if (existingRoomId) {
      const room = this.rooms.get(existingRoomId);
      if (room && room.status === 'playing') {
        // 游戏进行中不允许离开
        const socket = this.io.sockets.sockets.get(socketId);
        if (socket) socket.emit('queueLeft', { message: '游戏进行中，无法重新匹配' });
        return { message: '游戏进行中' };
      }
      // waiting/countdown/finished 阶段都可以离开
      this._removeFromRoom(socketId);
    }

    // 先检查是否有等待中的房间可以直接加入
    for (const [roomId, room] of this.rooms) {
      if (room.status === 'waiting' && room.players.size < MAX_PLAYERS) {
        this._joinPlayerToRoom(room, socketId, name);

        // 如果房间满员，立即开始倒计时
        if (room.players.size >= MAX_PLAYERS) {
          if (room.waitTimer) {
            clearTimeout(room.waitTimer);
            room.waitTimer = null;
          }
          this._startCountdown(roomId, room);
        } else {
          this._emitRoomUpdate(room);
        }

        const socket = this.io.sockets.sockets.get(socketId);
        if (socket) {
          socket.emit('matchFound', {
            roomId,
            playerCount: room.players.size,
            message: `加入房间！${room.players.size}/${MAX_PLAYERS} 人`
          });
        }

        // 通知房间内其他玩家
        this.io.to(roomId).emit('roomUpdate', {
          roomId: room.roomId,
          players: this._getPlayersList(room),
          playerCount: room.players.size,
          maxPlayers: MAX_PLAYERS,
          status: room.status,
          message: `新玩家加入！(${room.players.size}/${MAX_PLAYERS})`
        });

        return { message: '加入等待中的房间', roomId };
      }
    }

    // 没有等待中的房间，加入队列
    this.waitingQueue.push({ socketId, name });
    const socket = this.io.sockets.sockets.get(socketId);
    if (socket) socket.join('queue');

    // 尝试匹配
    this.tryMatch();

    return {
      position: this.waitingQueue.length,
      message: this.waitingQueue.length < MIN_PLAYERS
        ? `等待中... (${this.waitingQueue.length}/${MIN_PLAYERS})`
        : `队列中 ${this.waitingQueue.length} 人等待匹配`
    };
  }

  /**
   * 玩家离开匹配队列
   */
  leaveQueue(socketId) {
    this.waitingQueue = this.waitingQueue.filter(p => p.socketId !== socketId);
    const socket = this.io.sockets.sockets.get(socketId);
    if (socket) socket.leave('queue');

    // 通知剩余玩家
    this._notifyQueue();
    return { message: '已离开匹配队列' };
  }

  /**
   * 尝试匹配：2人即可匹配成功
   */
  tryMatch() {
    while (this.waitingQueue.length >= MIN_PLAYERS) {
      // 取出 2~4 人
      const matchCount = Math.min(
        this.waitingQueue.length,
        MAX_PLAYERS
      );

      const players = this.waitingQueue.splice(0, matchCount);
      this.createRoom(players);
    }

    this._notifyQueue();
  }

  _notifyQueue() {
    this.waitingQueue.forEach((p, i) => {
      const need = MIN_PLAYERS - this.waitingQueue.length;
      const msg = this.waitingQueue.length < MIN_PLAYERS
        ? `等待中... (${this.waitingQueue.length}/${MIN_PLAYERS})`
        : `正在匹配... (队列 ${this.waitingQueue.length} 人)`;
      this.io.to(p.socketId).emit('queueUpdate', {
        position: i + 1,
        count: this.waitingQueue.length,
        message: msg
      });
    });
  }

  /**
   * 创建房间并进入等待阶段
   */
  createRoom(players) {
    this.roomCounter++;
    const roomId = `room_${this.roomCounter}`;

    const game = new Game(roomId, this.io);
    game.onGameOver = () => {
      room.status = 'finished';
      this._cleanupRoom(roomId, room);
    };

    const room = {
      roomId,
      game,
      players: new Map(), // socketId -> { name, ... }
      status: 'waiting', // waiting -> countdown -> playing -> finished
      countdown: 3,       // 开局倒计时
      waitTimer: null,     // 等待额外玩家的计时器
      countdownTimer: null,
      createdAt: Date.now()
    };

    this.rooms.set(roomId, room);

    // 添加初始玩家到房间
    players.forEach(p => {
      this._joinPlayerToRoom(room, p.socketId, p.name);
    });

    // 通知已加入的玩家
    this._emitRoomUpdate(room);

    // 广播匹配成功消息
    this.io.to(roomId).emit('matchFound', {
      roomId,
      playerCount: room.players.size,
      message: `匹配成功！${room.players.size}/${MAX_PLAYERS} 人`
    });

    // 启动等待计时器：10秒内可以加入更多玩家
    room.waitTimer = setTimeout(() => {
      this._startCountdown(roomId, room);
    }, CONFIG.WAIT_EXTRA_TIME * 1000);
  }

  /**
   * 有新玩家想加入正在等待中的房间
   */
  joinRoomInProgress(socketId, name) {
    // 如果已在其他房间，先离开
    const existingRoomId = this.playerRoom.get(socketId);
    if (existingRoomId) {
      this._removeFromRoom(socketId);
    }

    // 找一个等待中的房间
    for (const [roomId, room] of this.rooms) {
      if (room.status === 'waiting' && room.players.size < MAX_PLAYERS) {
        this._joinPlayerToRoom(room, socketId, name);

        // 如果房间已满，立即开始倒计时
        if (room.players.size >= MAX_PLAYERS) {
          if (room.waitTimer) {
            clearTimeout(room.waitTimer);
            room.waitTimer = null;
          }
          this._startCountdown(roomId, room);
        } else {
          this._emitRoomUpdate(room);
        }

        return { roomId, success: true };
      }
    }
    return { success: false };
  }

  _joinPlayerToRoom(room, socketId, name) {
    const socket = this.io.sockets.sockets.get(socketId);
    if (!socket) return;

    // 从队列移除
    this.waitingQueue = this.waitingQueue.filter(p => p.socketId !== socketId);
    socket.leave('queue');

    // 加入 Socket.io Room
    socket.join(room.roomId);
    this.playerRoom.set(socketId, room.roomId);

    // 添加到房间玩家列表
    room.players.set(socketId, { name, joinedAt: Date.now() });

    // 添加到游戏逻辑
    room.game.addPlayer(socketId, name);

    // 注意：disconnect 监听在 server.js 连接时已设置，通过 handleDisconnect 处理
    // 不再在这里重复添加
  }

  _removeFromRoom(socketId) {
    const roomId = this.playerRoom.get(socketId);
    if (!roomId) return;

    const room = this.rooms.get(roomId);
    if (!room) {
      this.playerRoom.delete(socketId);
      return;
    }

    const prevStatus = room.status;
    room.players.delete(socketId);
    room.game.removePlayer(socketId);

    const socket = this.io.sockets.sockets.get(socketId);
    if (socket) socket.leave(roomId);

    this.playerRoom.delete(socketId);

    // 通知房间内其他人
    if (room.status === 'waiting' || room.status === 'countdown') {
      this.io.to(roomId).emit('playerLeft', {
        playerId: socketId,
        playerCount: room.players.size,
        message: '有玩家离开了'
      });
      this._emitRoomUpdate(room);

      // 如果房间空了，清理
      if (room.players.size === 0) {
        this._cleanupRoom(roomId, room);
      } else if (room.status === 'countdown' && room.players.size < MIN_PLAYERS) {
        // 倒计时中人数不足，回到等待阶段重新接受匹配
        if (room.countdownTimer) { clearInterval(room.countdownTimer); room.countdownTimer = null; }
        room.status = 'waiting';
        room.game.snakes.clear();
        room.players.forEach((data, pid) => {
          room.game.addPlayer(pid, data.name);
        });
        // 重新开启等待计时器
        room.waitTimer = setTimeout(() => {
          this._startCountdown(roomId, room);
        }, CONFIG.WAIT_EXTRA_TIME * 1000);
        this.io.to(roomId).emit('roomUpdate', {
          roomId: room.roomId,
          players: this._getPlayersList(room),
          playerCount: room.players.size,
          maxPlayers: MAX_PLAYERS,
          status: room.status,
          message: `等待更多玩家加入... (${room.players.size}/${MAX_PLAYERS})`
        });
      }
    } else if (room.status === 'playing') {
      this.io.to(roomId).emit('playerLeft', {
        playerId: socketId,
        playerCount: room.players.size,
        message: '有玩家离开了游戏'
      });

      if (room.players.size === 0) {
        this._cleanupRoom(roomId, room);
      }
    }
  }

  /**
   * 通知房间内玩家更新
   */
  _emitRoomUpdate(room) {
    this.io.to(room.roomId).emit('roomUpdate', {
      roomId: room.roomId,
      players: this._getPlayersList(room),
      playerCount: room.players.size,
      maxPlayers: MAX_PLAYERS,
      status: room.status,
      message: `等待更多玩家加入... (${room.players.size}/${MAX_PLAYERS})`
    });
  }

  _getPlayersList(room) {
    return [...room.players.entries()].map(([id, data]) => {
      const snake = room.game.snakes.get(id);
      return {
        id,
        name: data.name,
        color: snake ? snake.color : '#888'
      };
    });
  }

  /**
   * 开始开局倒计时（3秒）
   */
  _startCountdown(roomId, room) {
    if (room.status !== 'waiting') return;
    room.status = 'countdown';
    room.countdown = 3;

    this.io.to(roomId).emit('countdownStart', {
      count: 3,
      message: '游戏即将开始！'
    });

    room.countdownTimer = setInterval(() => {
      room.countdown--;

      this.io.to(roomId).emit('countdown', {
        count: room.countdown,
        message: room.countdown > 0
          ? `${room.countdown}...`
          : 'GO!'
      });

      if (room.countdown <= 0) {
        clearInterval(room.countdownTimer);
        room.countdownTimer = null;
        room.status = 'playing';
        room.game.start();
      }
    }, 1000);
  }

  _cleanupRoom(roomId, room) {
    if (room.waitTimer) { clearTimeout(room.waitTimer); room.waitTimer = null; }
    if (room.countdownTimer) { clearInterval(room.countdownTimer); room.countdownTimer = null; }
    room.game.stop();

    // 清除所有仍在房间中的玩家的 playerRoom 映射
    for (const [socketId] of room.players) {
      this.playerRoom.delete(socketId);
      const socket = this.io.sockets.sockets.get(socketId);
      if (socket) socket.leave(roomId);
    }
    room.players.clear();

    this.rooms.delete(roomId);
  }

  /**
   * 玩家断开连接
   */
  handleDisconnect(socketId) {
    // 从队列移除
    this.waitingQueue = this.waitingQueue.filter(p => p.socketId !== socketId);
    this._notifyQueue();

    // 从房间移除
    this._removeFromRoom(socketId);
  }

  /**
   * 处理方向输入
   */
  handleDirection(socketId, direction) {
    const roomId = this.playerRoom.get(socketId);
    if (roomId) {
      const room = this.rooms.get(roomId);
      if (room && room.status === 'playing') {
        room.game.handleDirection(socketId, direction);
      }
    }
  }

  /**
   * 获取玩家所在房间状态
   */
  getPlayerRoom(socketId) {
    const roomId = this.playerRoom.get(socketId);
    if (roomId) {
      const room = this.rooms.get(roomId);
      if (room) return room.game.getState();
    }
    return null;
  }

  getStats() {
    return {
      totalRooms: this.rooms.size,
      totalPlayers: this.playerRoom.size,
      queueLength: this.waitingQueue.length
    };
  }
}

module.exports = RoomManager;
