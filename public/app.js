// ── Socket.IO connection ──
const socket = io();

// ── Anonymous Identity Generator ──
const ADJECTIVES = [
  "Sleepy", "Brave", "Chill", "Witty", "Bold", "Sneaky", "Calm", "Hyper",
  "Lazy", "Fierce", "Quiet", "Jolly", "Sly", "Zen", "Wild", "Swift",
  "Funky", "Cosmic", "Grumpy", "Lucky", "Mystic", "Nerdy", "Rebel", "Stealthy"
];

const ANIMALS = [
  "Panda", "Owl", "Fox", "Wolf", "Cat", "Penguin", "Falcon", "Otter",
  "Koala", "Tiger", "Dolphin", "Hawk", "Raccoon", "Lynx", "Raven", "Bear",
  "Parrot", "Sloth", "Shark", "Eagle", "Chameleon", "Badger", "Moose", "Gecko"
];

function generateAnonName() {
  const adj = ADJECTIVES[Math.floor(Math.random() * ADJECTIVES.length)];
  const animal = ANIMALS[Math.floor(Math.random() * ANIMALS.length)];
  const num = Math.floor(Math.random() * 100);
  return `${adj}${animal}${num}`;
}

// ── Session Identity ──
function getSessionId() {
  let id = sessionStorage.getItem("anon-session-id");
  if (!id) {
    id = crypto.randomUUID
      ? crypto.randomUUID()
      : Date.now().toString(36) + Math.random().toString(36).slice(2);
    sessionStorage.setItem("anon-session-id", id);
  }
  return id;
}

function getAnonNameForRoom(roomId) {
  const key = `anon-name-${roomId}`;
  let name = sessionStorage.getItem(key);
  if (!name) {
    name = generateAnonName();
    sessionStorage.setItem(key, name);
  }
  return name;
}

const SESSION_ID = getSessionId();

// ── DOM References ──
const roomListView = document.getElementById("room-list-view");
const chatView = document.getElementById("chat-view");
const roomsContainer = document.getElementById("rooms-container");
const createRoomForm = document.getElementById("create-room-form");
const roomTopicInput = document.getElementById("room-topic");
const roomCategorySelect = document.getElementById("room-category");
const chatTopic = document.getElementById("chat-topic");
const chatCategory = document.getElementById("chat-category");
const messagesContainer = document.getElementById("messages-container");
const sendMessageForm = document.getElementById("send-message-form");
const messageInput = document.getElementById("message-input");
const backBtn = document.getElementById("back-btn");
const filterBtns = document.querySelectorAll(".filter-btn");
const connectionStatus = document.getElementById("connection-status");

// ── State ──
let rooms = [];
let currentRoomId = null;
let activeFilter = "All";

// ── Helpers ──
function timeAgo(dateStr) {
  const seconds = Math.floor((Date.now() - new Date(dateStr).getTime()) / 1000);
  if (seconds < 60) return "just now";
  const minutes = Math.floor(seconds / 60);
  if (minutes < 60) return `${minutes}m ago`;
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return `${hours}h ago`;
  const days = Math.floor(hours / 24);
  return `${days}d ago`;
}

function escapeHTML(str) {
  const div = document.createElement("div");
  div.textContent = str;
  return div.innerHTML;
}

// ── Rendering ──
function renderRooms() {
  const filtered =
    activeFilter === "All"
      ? rooms
      : rooms.filter((r) => r.category === activeFilter);

  if (filtered.length === 0) {
    roomsContainer.innerHTML = `<p class="empty-state">${
      activeFilter === "All"
        ? "No conversations yet. Be the first to start one!"
        : `No conversations in "${activeFilter}" yet.`
    }</p>`;
    return;
  }

  roomsContainer.innerHTML = filtered
    .map(
      (room) => `
      <div class="room-card" data-room-id="${room.id}">
        <div class="room-card-left">
          <h3>${escapeHTML(room.topic)}</h3>
          <div class="room-meta">
            <span class="category-badge">${escapeHTML(room.category)}</span>
            <span>${timeAgo(room.createdAt)}</span>
          </div>
        </div>
        <div class="room-card-right">
          <div class="msg-count">${room.messageCount}</div>
          <div>messages</div>
        </div>
      </div>`
    )
    .join("");

  document.querySelectorAll(".room-card").forEach((card) => {
    card.addEventListener("click", () => openRoom(card.dataset.roomId));
  });
}

function renderMessages(messages) {
  if (!messages || messages.length === 0) {
    messagesContainer.innerHTML = `<p class="chat-empty">No messages yet. Start the conversation!</p>`;
    return;
  }

  messagesContainer.innerHTML = messages
    .map(
      (msg) => `
      <div class="message ${msg.senderId === SESSION_ID ? "self" : ""}">
        <div class="message-header">
          <span class="anon-name">${escapeHTML(msg.senderName)}</span>
          <span class="message-time">${timeAgo(msg.timestamp)}</span>
        </div>
        <div class="message-body">${escapeHTML(msg.text)}</div>
      </div>`
    )
    .join("");

  messagesContainer.scrollTop = messagesContainer.scrollHeight;
}

function appendMessage(msg) {
  // Remove empty state if present
  const empty = messagesContainer.querySelector(".chat-empty");
  if (empty) empty.remove();

  const div = document.createElement("div");
  div.className = `message ${msg.senderId === SESSION_ID ? "self" : ""}`;
  div.innerHTML = `
    <div class="message-header">
      <span class="anon-name">${escapeHTML(msg.senderName)}</span>
      <span class="message-time">${timeAgo(msg.timestamp)}</span>
    </div>
    <div class="message-body">${escapeHTML(msg.text)}</div>`;
  messagesContainer.appendChild(div);
  messagesContainer.scrollTop = messagesContainer.scrollHeight;
}

// ── Navigation ──
function openRoom(roomId) {
  currentRoomId = roomId;
  const room = rooms.find((r) => r.id === roomId);
  if (room) {
    chatTopic.textContent = room.topic;
    chatCategory.textContent = room.category;
  }

  roomListView.classList.add("hidden");
  chatView.classList.remove("hidden");

  messagesContainer.innerHTML = `<p class="chat-empty">Loading messages...</p>`;
  socket.emit("join-room", roomId);
  messageInput.focus();
}

function closeRoom() {
  if (currentRoomId) {
    socket.emit("leave-room", currentRoomId);
  }
  currentRoomId = null;
  chatView.classList.add("hidden");
  roomListView.classList.remove("hidden");
  renderRooms();
}

// ── Socket.IO Event Handlers ──

// Receive full room list on connect
socket.on("room-list", (roomList) => {
  rooms = roomList;
  renderRooms();
});

// A new room was created (by anyone)
socket.on("room-created", (room) => {
  rooms.unshift(room);
  if (!currentRoomId) {
    renderRooms();
  }
});

// Room message count updated
socket.on("room-updated", ({ roomId, messageCount }) => {
  const room = rooms.find((r) => r.id === roomId);
  if (room) {
    room.messageCount = messageCount;
    if (!currentRoomId) {
      renderRooms();
    }
  }
});

// Received full message history after joining a room
socket.on("room-messages", ({ roomId, topic, category, messages }) => {
  if (roomId === currentRoomId) {
    chatTopic.textContent = topic;
    chatCategory.textContent = category;
    renderMessages(messages);
  }
});

// A new message arrived in a room we're in
socket.on("new-message", ({ roomId, message }) => {
  if (roomId === currentRoomId) {
    appendMessage(message);
  }
});

// Error from server
socket.on("error-msg", (msg) => {
  console.error("Server error:", msg);
});

// Connection status indicators
socket.on("connect", () => {
  connectionStatus.textContent = "● Connected";
  connectionStatus.className = "status-connected";
});

socket.on("disconnect", () => {
  connectionStatus.textContent = "● Disconnected";
  connectionStatus.className = "status-disconnected";
});

// ── UI Event Listeners ──
createRoomForm.addEventListener("submit", (e) => {
  e.preventDefault();
  const topic = roomTopicInput.value.trim();
  const category = roomCategorySelect.value;
  if (!topic) return;

  socket.emit("create-room", { topic, category });
  roomTopicInput.value = "";
});

sendMessageForm.addEventListener("submit", (e) => {
  e.preventDefault();
  const text = messageInput.value.trim();
  if (!text || !currentRoomId) return;

  socket.emit("send-message", {
    roomId: currentRoomId,
    text,
    senderName: getAnonNameForRoom(currentRoomId),
    senderId: SESSION_ID,
  });
  messageInput.value = "";
});

backBtn.addEventListener("click", closeRoom);

filterBtns.forEach((btn) => {
  btn.addEventListener("click", () => {
    filterBtns.forEach((b) => b.classList.remove("active"));
    btn.classList.add("active");
    activeFilter = btn.dataset.filter;
    renderRooms();
  });
});

document.addEventListener("keydown", (e) => {
  if (e.key === "Escape" && currentRoomId) {
    closeRoom();
  }
});
