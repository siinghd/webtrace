module.exports = {
  apps: [{
    name: 'webtrace',
    script: 'server/index.ts',
    interpreter: 'bun',
    instances: 1,
    exec_mode: 'fork',
    env: {
      PORT: 3040
    },
    watch: false,
    max_memory_restart: '500M',
    error_file: '/home/deploy/logs/webtrace-error.log',
    out_file: '/home/deploy/logs/webtrace-out.log',
    log_date_format: 'YYYY-MM-DD HH:mm:ss Z'
  }]
};
