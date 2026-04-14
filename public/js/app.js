/**
 * MultiPeo - 单页应用入口
 * 大厅 + 游戏共用一个 Socket 连接，页面切换不走刷新
 */

// ============ 页面路由 ============
const lobbyPage = document.getElementById('lobbyPage');
const gamePage = document.getElementById('gamePage');

// 初始化：显示大厅
lobbyPage.style.display = 'block';
gamePage.style.display = 'none';

function showPage(page) {
  document.querySelectorAll('.page').forEach(p => {
    p.classList.remove('active');
    p.style.display = 'none';
  });
  // 游戏页面用 flex 布局，大厅用 block
  page.style.display = page === gamePage ? 'flex' : 'block';
  page.classList.add('active');
  document.body.classList.toggle('game-body', page === gamePage);
}

// ============ 大厅 DOM ============
const playerNameInput = document.getElementById('playerName');
const startBtn = document.getElementById('startBtn');
const cancelBtn = document.getElementById('cancelBtn');
const matchStatus = document.getElementById('matchStatus');
const matchText = document.getElementById('matchText');
const onlineCount = document.getElementById('onlineCount');
const roomCount = document.getElementById('roomCount');
const queueCount = document.getElementById('queueCount');

// ============ 游戏 DOM ============
const gameCanvas = document.getElementById('gameCanvas');
const roomIdDisplay = document.getElementById('roomIdDisplay');
const scoreboard = document.getElementById('scoreboard');
const countdownOverlay = document.getElementById('countdownOverlay');
const countdownText = document.getElementById('countdownText');
const chatMessages = document.getElementById('chatMessages');
const chatInput = document.getElementById('chatInput');
const mobileControls = document.getElementById('mobileControls');
const backBtn = document.getElementById('backBtn');
const gameOverPanel = document.getElementById('gameOverPanel');
const gameOverResults = document.getElementById('gameOverResults');
const playAgainBtn = document.getElementById('playAgainBtn');

// ============ Socket（全局唯一） ============
const socket = io();

// ============ 游戏客户端 ============
let gameClient = null;

// ============ 大厅逻辑 ============

// 从 localStorage 恢复昵称
const savedName = localStorage.getItem('multipeo_name');
if (savedName) {
  playerNameInput.value = savedName;
  socket.emit('setName', savedName);
}

// 昵称变更
playerNameInput.addEventListener('input', () => {
  const name = playerNameInput.value.trim();
  if (name) {
    localStorage.setItem('multipeo_name', name);
    socket.emit('setName', name);
  }
});

// Enter 键开始匹配
playerNameInput.addEventListener('keydown', (e) => {
  if (e.key === 'Enter') startBtn.click();
});

// 开始匹配
startBtn.addEventListener('click', () => {
  const name = playerNameInput.value.trim() || `玩家${Math.floor(Math.random() * 9000) + 1000}`;
  playerNameInput.value = name;
  localStorage.setItem('multipeo_name', name);
  socket.emit('setName', name);
  socket.emit('joinQueue');

  startBtn.classList.add('hidden');
  matchStatus.classList.remove('hidden');
  matchText.textContent = '正在寻找对手...';
});

// 取消匹配
cancelBtn.addEventListener('click', () => {
  socket.emit('leaveQueue');
  matchStatus.classList.add('hidden');
  startBtn.classList.remove('hidden');
});

// 更新服务器统计
async function updateStats() {
  try {
    const res = await fetch('/api/stats');
    const data = await res.json();
    onlineCount.textContent = data.online;
    roomCount.textContent = data.totalRooms;
    queueCount.textContent = data.queueLength;
  } catch (e) { /* ignore */ }
}

updateStats();
setInterval(updateStats, 3000);

// ============ Socket 事件 ============

// 队列
socket.on('queueJoined', (data) => {
  matchText.textContent = data.message;
});

socket.on('queueUpdate', (data) => {
  matchText.textContent = data.message;
});

socket.on('queueLeft', (data) => {
  matchStatus.classList.add('hidden');
  startBtn.classList.remove('hidden');
});

// 匹配成功 → 切到游戏页，显示等待房间
socket.on('matchFound', (data) => {
  // 初始化游戏客户端
  gameClient = new GameClient(gameCanvas);
  gameClient.setMyId(socket.id);

  // 更新 UI
  roomIdDisplay.textContent = data.roomId;

  // 切换页面
  showPage(gamePage);

  // 显示等待覆盖层
  countdownOverlay.style.display = 'flex';
  countdownOverlay.classList.remove('hidden');
  countdownText.textContent = `匹配成功！${data.playerCount}/${4} 人`;
  countdownText.style.fontSize = '28px';
  countdownText.style.color = '#fff';

  console.log(`匹配成功: ${data.roomId}`);
});

// 房间更新（有新玩家加入等待）
socket.on('roomUpdate', (data) => {
  updateScoreboard(data.players);
  countdownText.textContent = `${data.message}`;
  countdownText.style.fontSize = '24px';
  countdownText.style.color = '#4ecdc4';

  // 更新倒计时提示
  const waitHint = document.getElementById('waitHint');
  if (waitHint) waitHint.textContent = `等待更多玩家加入... (${data.playerCount}/${data.maxPlayers})`;
});

// 倒计时开始
socket.on('countdownStart', (data) => {
  updateScoreboardForGame();
  gameClient.render();
  countdownText.textContent = '游戏即将开始！';
  countdownText.style.fontSize = '28px';
  countdownText.style.color = '#ffa502';
});

// 匹配成功 → 兼容旧事件（已被 matchFound + countdownStart 替代）
socket.on('roomJoined', (data) => {
  gameClient = new GameClient(gameCanvas);
  gameClient.setMyId(socket.id);
  roomIdDisplay.textContent = data.roomId;
  showPage(gamePage);
  countdownOverlay.style.display = 'flex';
  countdownOverlay.classList.remove('hidden');
  countdownText.textContent = '匹配成功!';
  countdownText.style.fontSize = '32px';
  countdownText.style.color = '#fff';
});

socket.on('countdown', (data) => {
  countdownText.textContent = data.message;
  countdownText.style.fontSize = data.count <= 0 ? '60px' : '36px';
  countdownText.style.color = data.count <= 0 ? '#2ed573' : '#fff';

  if (data.count <= 0) {
    setTimeout(() => {
      countdownOverlay.style.display = 'none';
    }, 800);
  }
});

socket.on('gameState', (state) => {
  if (gameClient) gameClient.updateState(state);
  updateScoreboard(state.snakes);
});

socket.on('gameOver', (data) => {
  if (gameClient) gameClient.gameOver = true;
  showGameOver(data);
});

socket.on('playerLeft', (data) => {
  addChatMessage('系统', data.message, '#ffd93d');
});

socket.on('chat', (data) => {
  addChatMessage(data.from, data.text);
});

// ============ 输入处理 ============

const directionKeys = {
  ArrowUp: 'up', ArrowDown: 'down', ArrowLeft: 'left', ArrowRight: 'right',
  w: 'up', s: 'down', a: 'left', d: 'right',
  W: 'up', S: 'down', A: 'left', D: 'right'
};

document.addEventListener('keydown', (e) => {
  const dir = directionKeys[e.key];
  if (dir && gameClient && !gameClient.gameOver) {
    e.preventDefault();
    socket.emit('direction', dir);
  }
});

// 移动端方向按钮
if (mobileControls) {
  mobileControls.addEventListener('click', (e) => {
    const btn = e.target.closest('[data-dir]');
    if (btn) socket.emit('direction', btn.dataset.dir);
  });

  // 触摸滑动
  let touchStartX = 0, touchStartY = 0;
  gameCanvas.addEventListener('touchstart', (e) => {
    touchStartX = e.touches[0].clientX;
    touchStartY = e.touches[0].clientY;
  });
  gameCanvas.addEventListener('touchend', (e) => {
    const dx = e.changedTouches[0].clientX - touchStartX;
    const dy = e.changedTouches[0].clientY - touchStartY;
    if (Math.abs(dx) < 20 && Math.abs(dy) < 20) return;
    if (Math.abs(dx) > Math.abs(dy)) {
      socket.emit('direction', dx > 0 ? 'right' : 'left');
    } else {
      socket.emit('direction', dy > 0 ? 'down' : 'up');
    }
  });
}

// 聊天
chatInput?.addEventListener('keydown', (e) => {
  if (e.key === 'Enter' && chatInput.value.trim()) {
    socket.emit('chat', chatInput.value.trim());
    chatInput.value = '';
  }
});

// 返回大厅
backBtn?.addEventListener('click', () => {
  // 通知服务端离开房间
  socket.emit('leaveRoom');
  if (gameClient) {
    gameClient.stop();
    gameClient = null;
  }
  gameOverPanel.style.display = 'none';
  countdownOverlay.style.display = 'none';
  showPage(lobbyPage);
  startBtn.classList.remove('hidden');
  matchStatus.classList.add('hidden');
});

// 再来一局
playAgainBtn?.addEventListener('click', () => {
  // 先通知服务端离开房间
  socket.emit('leaveRoom');
  if (gameClient) {
    gameClient.stop();
    gameClient = null;
  }
  gameOverPanel.style.display = 'none';
  countdownOverlay.style.display = 'none';
  // 重新加入匹配队列
  socket.emit('joinQueue');
});

// ============ 辅助函数 ============

function updateScoreboardForGame() {
  // 在倒计时开始时，从 DOM 获取当前玩家列表并渲染完整计分板
  // 服务端会在第一个 gameState 中发送完整数据
}

function updateScoreboard(snakes) {
  if (!scoreboard) return;
  const sorted = [...snakes].sort((a, b) => b.score - a.score);
  scoreboard.innerHTML = sorted.map((s, i) => {
    const isMe = s.id === socket.id;
    const statusIcon = s.alive ? '' : '💀';
    const buffIcons = (s.boost ? '⚡' : '') + (s.doubleScore ? '✨' : '');
    return `
      <div class="score-item ${isMe ? 'me' : ''}" style="border-left: 3px solid ${s.color}">
        <span class="rank">#${i + 1}</span>
        <span class="name" style="color: ${s.color}">${statusIcon}${s.name}</span>
        <span class="buff">${buffIcons}</span>
        <span class="score">${s.score}</span>
        <span class="length">🪱${s.length || s.segments?.length || 0}</span>
      </div>
    `;
  }).join('');
}

function addChatMessage(from, text, color) {
  if (!chatMessages) return;
  const div = document.createElement('div');
  div.className = 'chat-msg';
  div.innerHTML = `<span style="color:${color || '#4ecdc4'}; font-weight:bold">${from}:</span> ${escapeHtml(text)}`;
  chatMessages.appendChild(div);
  chatMessages.scrollTop = chatMessages.scrollHeight;
}

function showGameOver(data) {
  gameOverPanel.style.display = 'flex';

  const sortedScores = [...data.scores].sort((a, b) => b.score - a.score);
  gameOverResults.innerHTML = sortedScores.map((s, i) => {
    const isMe = s.id === socket.id;
    const isWinner = data.winner && data.winner.id === s.id;
    const medal = i === 0 ? '🥇' : i === 1 ? '🥈' : i === 2 ? '🥉' : `#${i + 1}`;
    return `
      <div class="result-item ${isMe ? 'me' : ''} ${isWinner ? 'winner' : ''}">
        <span class="medal">${medal}</span>
        <span class="result-name">${s.name}</span>
        <span class="result-score">${s.score} 分</span>
        <span class="result-kills">击杀: ${s.killCount}</span>
      </div>
    `;
  }).join('');

  const winnerName = data.winner ? data.winner.name : '无';
  addChatMessage('系统', `🏆 游戏结束！${winnerName} 获胜！`, '#ffa502');
}

function escapeHtml(text) {
  const div = document.createElement('div');
  div.textContent = text;
  return div.innerHTML;
}
