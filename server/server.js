const express = require('express');
const http = require('http');
const { Server } = require('socket.io');
const cors = require('cors');
const { initSocketHandler } = require('./sockets/socketHandler');
const SimulationEngine = require('./engine/SimulationEngine');

const app = express();
const server = http.createServer(app);

app.use(cors());
app.use(express.json());

app.get('/health', (req, res) => {
  res.json({ status: 'healthy', timestamp: Date.now() });
});

const PORT = process.env.PORT || 5001;

async function bootstrap() {
  try {
    // Initialize Simulation Engine and Socket.IO handler
    const io = new Server(server, {
      cors: {
        origin: '*', // Allow all origins for development
        methods: ['GET', 'POST']
      }
    });

    await SimulationEngine.init();
    await initSocketHandler(io);

    server.listen(PORT, () => {
      console.log(`====================================================`);
      console.log(`  CrashLoop Simulation Server listening on port ${PORT}`);
      console.log(`====================================================`);
    });
  } catch (err) {
    console.error('Fatal Server Boot Error:', err);
    process.exit(1);
  }
}

bootstrap();
