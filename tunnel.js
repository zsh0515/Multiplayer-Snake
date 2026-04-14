// tunnel.js - 启动 localtunnel 并保存 URL
const lt = require('localtunnel');
const fs = require('fs');

async function main() {
  try {
    const tunnel = await lt(3000);
    const url = tunnel.url;
    
    // 保存到文件
    fs.writeFileSync('tunnel_url.txt', url);
    console.log('公网地址:', url);
    console.log('将此地址发给朋友即可联机');
    console.log('按 Ctrl+C 关闭隧道');
    
    tunnel.on('close', () => {
      console.log('隧道已关闭');
      process.exit(0);
    });
    
    tunnel.on('error', (err) => {
      console.error('隧道错误:', err.message);
    });
  } catch (err) {
    console.error('启动失败:', err.message);
    process.exit(1);
  }
}

main();
