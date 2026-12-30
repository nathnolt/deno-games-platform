// pm2 start ecosystem.config.cjs
module.exports = {
  apps: [{
    name: 'games-platform',
    cwd: __dirname,
    script: 'server/main.js',
    interpreter: 'deno', // if pm2 cannot find it: the full path that `which deno` prints
    interpreter_args: 'run --allow-net --allow-read=. --allow-env=PORT --allow-sys=networkInterfaces',
    exec_mode: 'fork', // not cluster: parties live in the memory of one process
    instances: 1,
    env: { PORT: '9001' },
    restart_delay: 2000,
    max_memory_restart: '700M',
  }],
};
