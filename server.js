const express = require("express");
const http = require("http");
const { Server } = require("socket.io");
const fs = require("fs");
const path = require("path");

const app = express();
const server = http.createServer(app);
const io = new Server(server);

const PORT = process.env.PORT || 3000;
const DATA_FILE = path.join(__dirname, "data.json");

// ── Data persistence ──
let rooms = [];

function loadData() {
  try {
    if (fs.existsSync(DATA_FILE)) {
      rooms = JSON.parse(fs.readFileSync(DATA_FILE, "utf-8"));
    }
  } catch (err) {
    console.error("Failed to load data:", err.message);
    rooms = [];
  }
}

function saveData() {
  try {
    fs.writeFileSync(DATA_FILE, JSON.stringify(rooms, null, 2));
  } catch (err) {
    console.error("Failed to save data:", err.message);
  }
}

loadData();

// ── Serve static files ──
app.use(express.static(path.join(__dirname, "public")));

// ── Socket.IO events ──
io.on("connection", (socket) => {
  console.log(`User connected: ${socket.id}`);

  // Send all rooms (without full message history) for the room list
  function getRoomList() {
    return rooms.map((r) => ({
      id: r.id,
      topic: r.topic,
      category: r.category,
      createdAt: r.createdAt,
      messageCount: r.messages.length,
    }));
  }

  socket.emit("room-list", getRoomList());

  // Create a new room
  socket.on("create-room", ({ topic, category }) => {
    if (!topic || !topic.trim() || !category) return;

    const room = {
      id: Date.now().toString(36) + Math.random().toString(36).slice(2, 8),
      topic: topic.trim().slice(0, 100),
      category,
      createdAt: new Date().toISOString(),
      messages: [],
    };

    rooms.unshift(room);
    saveData();

    // Broadcast new room to all connected clients
    io.emit("room-created", {
      id: room.id,
      topic: room.topic,
      category: room.category,
      createdAt: room.createdAt,
      messageCount: 0,
    });
  });

  // Join a room
  socket.on("join-room", (roomId) => {
    const room = rooms.find((r) => r.id === roomId);
    if (!room) {
      socket.emit("error-msg", "Room not found.");
      return;
    }

    // Leave any previous rooms (except the socket's own room)
    for (const r of socket.rooms) {
      if (r !== socket.id) socket.leave(r);
    }

    socket.join(roomId);

    // Send full message history for this room
    socket.emit("room-messages", {
      roomId: room.id,
      topic: room.topic,
      category: room.category,
      messages: room.messages,
    });
  });

  // Leave a room
  socket.on("leave-room", (roomId) => {
    socket.leave(roomId);
  });

  // Send a message
  socket.on("send-message", ({ roomId, text, senderName, senderId }) => {
    if (!text || !text.trim() || !roomId || !senderName || !senderId) return;

    const room = rooms.find((r) => r.id === roomId);
    if (!room) return;

    const msg = {
      id: Date.now().toString(36) + Math.random().toString(36).slice(2, 6),
      senderId,
      senderName: senderName.slice(0, 30),
      text: text.trim().slice(0, 500),
      timestamp: new Date().toISOString(),
    };

    room.messages.push(msg);
    saveData();

    // Broadcast message to everyone in the room
    io.to(roomId).emit("new-message", { roomId, message: msg });

    // Update message count for room list on all clients
    io.emit("room-updated", { roomId, messageCount: room.messages.length });
  });

  socket.on("disconnect", () => {
    console.log(`User disconnected: ${socket.id}`);
  });
});

// ── Start server ──
server.listen(PORT, "0.0.0.0", () => {
  console.log(`AnonCampus server running at http://localhost:${PORT}`);
  console.log(`For LAN access, use http://<your-local-ip>:${PORT}`);
});
