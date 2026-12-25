module.exports = {
  apps: [
    {
      name: 'eduwisata-api',
      cwd: '/var/www/eduwisata/backend',
      script: 'src/server.js',
      // Wajib 1 worker fork mode di VPS 2 GB RAM (specvps.md) agar heap + sharp tidak berlipat
      instances: 1,
      exec_mode: 'fork',
      node_args: '--max-old-space-size=512',
      max_memory_restart: '512M',
      env: {
        NODE_ENV: 'production',
      },
      out_file: '/var/log/pm2/eduwisata-api-out.log',
      error_file: '/var/log/pm2/eduwisata-api-err.log',
      time: true,
      kill_timeout: 12000,
    },
  ],
}
