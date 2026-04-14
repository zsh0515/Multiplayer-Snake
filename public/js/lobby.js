/**
 * 大厅逻辑
 * 处理匹配队列和页面跳转
 */

const socket = io();

// DOM 元素
const playerNameInput = document.getElementById('playerName');
const startBtn = document.getElementById('startBtn');
const cancelBtn = document.getElementById('cancelBtn');
const matchStatus = document.getElementById('matchStatus');
const matchText = document.getElementById('matchText');
const onlineCount = document.getElementById('onlineCount');
const roomCount = document.getElementById('roomCount');
const queueCount = document.getElementById('queueCount');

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
  if (e.key === 'Enter') {
    startBtn.click();
  }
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
});

// 取消匹配
cancelBtn.addEventListener('click', () => {
  socket.emit('leaveQueue');
  matchStatus.classList.add('hidden');
  startBtn.classList.remove('hidden');
});

// Socket 事件

socket.on('queueJoined', (data) => {
  matchText.textContent = data.message;
});

socket.on('queueUpdate', (data) => {
  matchText.textContent = data.message;
});

socket.on('queueLeft', () => {
  matchStatus.classList.add('hidden');
  startBtn.classList.remove('hidden');
});

socket.on('roomJoined', (data) => {
  // 跳转到游戏页面
  window.location.href = '/game.html';
});

// 更新服务器统计
async function updateStats() {
  try {
    const res = await fetch('/api/stats');
    const data = await res.json();
    onlineCount.textContent = data.online;
    roomCount.textContent = data.totalRooms;
    queueCount.textContent = data.queueLength;
  } catch (e) {
    // ignore
  }
}

updateStats();
setInterval(updateStats, 3000);
