const express = require('express');
const http = require('http');
const { Server } = require('socket.io');
const cors = require('cors');

const app = express();
const server = http.createServer(app);
const io = new Server(server, {
  cors: { origin: '*', methods: ['GET', 'POST'] }
});

app.use(cors());
app.use(express.json());

// Simpan device yang konek
const devices = {};
const dashboards = {};

// REST API - cek server
app.get('/', (req, res) => {
  res.json({ status: 'SafeKid Server Online', devices: Object.keys(devices).length });
});

// Cek device by token
app.get('/device/:token', (req, res) => {
  const token = req.params.token;
  if (devices[token]) {
    res.json({ connected: true, info: devices[token].info });
  } else {
    res.json({ connected: false });
  }
});

io.on('connection', (socket) => {
  console.log('New connection:', socket.id);

  // APK connect dengan token
  socket.on('device:register', (data) => {
    const { token, info } = data;
    devices[token] = { socketId: socket.id, info, token };
    socket.token = token;
    socket.role = 'device';
    console.log('Device registered:', token);

    // Beritahu dashboard kalau device online
    if (dashboards[token]) {
      io.to(dashboards[token]).emit('device:online', { token, info });
    }

    socket.emit('device:registered', { success: true });
  });

  // Dashboard connect dengan token
  socket.on('dashboard:connect', (data) => {
    const { token } = data;
    dashboards[token] = socket.id;
    socket.token = token;
    socket.role = 'dashboard';
    console.log('Dashboard connected for token:', token);

    // Cek apakah device sudah online
    if (devices[token]) {
      socket.emit('device:online', { token, info: devices[token].info });
    } else {
      socket.emit('device:offline', { token });
    }
  });

  // Dashboard kirim perintah ke device
  socket.on('command', (data) => {
    const { token, cmd, params } = data;
    if (devices[token]) {
      io.to(devices[token].socketId).emit('command', { cmd, params });
      socket.emit('command:sent', { success: true, cmd });
    } else {
      socket.emit('command:sent', { success: false, error: 'Device offline' });
    }
  });

  // Device kirim hasil ke dashboard
  socket.on('result', (data) => {
    const { token, cmd, result } = data;
    if (dashboards[token]) {
      io.to(dashboards[token]).emit('result', { cmd, result });
    }
  });

  // Device kirim info realtime
  socket.on('device:info', (data) => {
    const { token, info } = data;
    if (devices[token]) {
      devices[token].info = { ...devices[token].info, ...info };
    }
    if (dashboards[token]) {
      io.to(dashboards[token]).emit('device:info', { token, info });
    }
  });

  // Disconnect
  socket.on('disconnect', () => {
    if (socket.role === 'device' && socket.token) {
      delete devices[socket.token];
      console.log('Device disconnected:', socket.token);
      if (dashboards[socket.token]) {
        io.to(dashboards[socket.token]).emit('device:offline', { token: socket.token });
      }
    }
    if (socket.role === 'dashboard' && socket.token) {
      delete dashboards[socket.token];
      console.log('Dashboard disconnected:', socket.token);
    }
  });
});

const PORT = process.env.PORT || 3000;
server.listen(PORT, () => {
  console.log('SafeKid Server running on port', PORT);
});
