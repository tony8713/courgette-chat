const express = require("express");
const http = require("http");
const { Server } = require("socket.io");
const path = require("path");
const fs = require("fs");
const crypto = require("crypto");

const app = express();
const server = http.createServer(app);
const io = new Server(server, { maxHttpBufferSize: 5e6 });

app.use(express.static(path.join(__dirname, "public")));

const DATA_FILE = path.join(__dirname, "data.json");
const UPLOADS_DIR = path.join(__dirname, "public", "uploads");
if (!fs.existsSync(UPLOADS_DIR)) fs.mkdirSync(UPLOADS_DIR, { recursive: true });

const AVATAR_COLORS = ["#6c5ce7","#e84393","#00b894","#fdcb6e","#e17055","#0984e3","#d63031","#00cec9","#6ab04c","#eb4d4b"];

let users = new Map();
const sockets = new Map();
let chatHistory = new Map();
let groups = new Map();
let groupIdCounter = 1;

// ─── Persistence ───

function loadData() {
  if (!fs.existsSync(DATA_FILE)) return;
  try {
    const raw = JSON.parse(fs.readFileSync(DATA_FILE, "utf8"));
    if (raw.users) for (const [k, v] of Object.entries(raw.users)) {
      users.set(k, { passwordHash: v.passwordHash, socketId: null, friends: new Set(v.friends || []), blocked: new Set(v.blocked || []),
        profile: v.profile || { displayName: k, bio: "", avatarColor: "#6c5ce7", avatar: null } });
    }
    if (raw.chatHistory) for (const [k, v] of Object.entries(raw.chatHistory)) chatHistory.set(k, v);
    if (raw.groups) for (const [k, v] of Object.entries(raw.groups)) {
      groups.set(k, { id: v.id, name: v.name, creator: v.creator, members: new Set(v.members || []), avatar: v.avatar || null });
    }
    if (raw.groupIdCounter) groupIdCounter = raw.groupIdCounter;
    console.log(`Loaded ${users.size} users, ${groups.size} groups`);
  } catch (e) { console.error("Failed to load data:", e.message); }
}

function saveData() {
  const data = { users: {}, chatHistory: {}, groups: {}, groupIdCounter };
  for (const [k, v] of users) data.users[k] = { passwordHash: v.passwordHash, friends: Array.from(v.friends), blocked: Array.from(v.blocked), profile: v.profile };
  for (const [k, v] of chatHistory) data.chatHistory[k] = v;
  for (const [k, v] of groups) data.groups[k] = { id: v.id, name: v.name, creator: v.creator, members: Array.from(v.members), avatar: v.avatar || null };
  fs.writeFileSync(DATA_FILE, JSON.stringify(data));
}

setInterval(saveData, 30000);
process.on("SIGINT", () => { saveData(); process.exit(); });
process.on("SIGTERM", () => { saveData(); process.exit(); });
loadData();

function getChatId(a, b) { return [a, b].sort().join(":"); }
function hashPassword(pw) { return crypto.createHash("sha256").update(pw).digest("hex"); }
function userPayload(u) { const d = users.get(u); return { username: u, online: !!(d && d.socketId), profile: d ? d.profile : null }; }

function relay(event) {
  return (data) => {
    const target = typeof data === "string" ? data : data.to;
    if (!target) return;
    const them = users.get(target);
    if (them && them.socketId) {
      const payload = typeof data === "string" ? username : { ...data, from: username, to: undefined };
      io.to(them.socketId).emit(event, payload);
    }
  };
  // Note: username captured via closure from the connection handler
}

io.on("connection", (socket) => {
  let username = null;

  function fwd(event) {
    return (data) => {
      if (!username) return;
      const to = typeof data === "string" ? data : data?.to;
      if (!to) return;
      const them = users.get(to);
      if (them && them.socketId) {
        if (typeof data === "string") io.to(them.socketId).emit(event, username);
        else { const send = { ...data, from: username }; delete send.to; io.to(them.socketId).emit(event, send); }
      }
    };
  }

  // ─── Auth ───
  socket.on("signup", ({ name, password }, cb) => {
    const trimmed = name.trim().toLowerCase().slice(0, 20);
    if (!trimmed) return cb({ ok: false, error: "Username is required" });
    if (password.length < 4) return cb({ ok: false, error: "Password must be at least 4 characters" });
    if (users.has(trimmed)) return cb({ ok: false, error: "Username already exists" });
    username = trimmed;
    sockets.set(socket.id, username);
    users.set(username, { passwordHash: hashPassword(password), socketId: socket.id, friends: new Set(), blocked: new Set(),
      profile: { displayName: trimmed, bio: "", avatarColor: AVATAR_COLORS[Math.floor(Math.random() * AVATAR_COLORS.length)], avatar: null } });
    saveData();
    notifyFriendsStatus(username, true);
    cb({ ok: true, friends: [], groups: [], blocked: [], profile: users.get(username).profile });
  });

  socket.on("login", ({ name, password }, cb) => {
    const trimmed = name.trim().toLowerCase().slice(0, 20);
    if (!trimmed) return cb({ ok: false, error: "Username is required" });
    if (!users.has(trimmed)) return cb({ ok: false, error: "Account not found" });
    const user = users.get(trimmed);
    if (user.passwordHash !== hashPassword(password)) return cb({ ok: false, error: "Wrong password" });
    if (user.socketId) { const old = io.sockets.sockets.get(user.socketId); if (old) old.disconnect(true); }
    username = trimmed;
    sockets.set(socket.id, username);
    user.socketId = socket.id;
    for (const [gid, g] of groups) { if (g.members.has(username)) socket.join(`group:${gid}`); }
    notifyFriendsStatus(username, true);
    cb({ ok: true, friends: getFriendList(username), groups: getGroupList(username), blocked: Array.from(user.blocked), profile: user.profile });
  });

  // ─── Profile ───
  socket.on("update-profile", ({ displayName, bio, avatarColor }, cb) => {
    if (!username) return cb({ ok: false });
    const u = users.get(username);
    if (displayName !== undefined) u.profile.displayName = displayName.trim().slice(0, 30) || username;
    if (bio !== undefined) u.profile.bio = bio.trim().slice(0, 150);
    if (avatarColor !== undefined && AVATAR_COLORS.includes(avatarColor)) u.profile.avatarColor = avatarColor;
    for (const friend of u.friends) { const f = users.get(friend); if (f && f.socketId) io.to(f.socketId).emit("profile-updated", { username, profile: u.profile }); }
    saveData(); cb({ ok: true, profile: u.profile });
  });

  socket.on("upload-avatar", ({ data, type }, cb) => {
    if (!username) return cb({ ok: false });
    const allowed = ["image/jpeg","image/png","image/gif","image/webp"];
    if (!allowed.includes(type)) return cb({ ok: false, error: "Only JPG, PNG, GIF, WEBP" });
    const buf = Buffer.from(data);
    if (buf.length > 4 * 1024 * 1024) return cb({ ok: false, error: "Max 4MB" });
    const ext = type.split("/")[1].replace("jpeg", "jpg");
    const filename = `${username}_${Date.now()}.${ext}`;
    const u = users.get(username);
    if (u.profile.avatar) { const old = path.join(UPLOADS_DIR, path.basename(u.profile.avatar)); if (fs.existsSync(old)) fs.unlinkSync(old); }
    fs.writeFileSync(path.join(UPLOADS_DIR, filename), buf);
    u.profile.avatar = `/uploads/${filename}`;
    for (const friend of u.friends) { const f = users.get(friend); if (f && f.socketId) io.to(f.socketId).emit("profile-updated", { username, profile: u.profile }); }
    saveData(); cb({ ok: true, avatar: u.profile.avatar, profile: u.profile });
  });

  socket.on("remove-avatar", (cb) => {
    if (!username) return cb({ ok: false });
    const u = users.get(username);
    if (u.profile.avatar) { const old = path.join(UPLOADS_DIR, path.basename(u.profile.avatar)); if (fs.existsSync(old)) fs.unlinkSync(old); u.profile.avatar = null; }
    for (const friend of u.friends) { const f = users.get(friend); if (f && f.socketId) io.to(f.socketId).emit("profile-updated", { username, profile: u.profile }); }
    saveData(); cb({ ok: true, profile: u.profile });
  });

  socket.on("get-profile", (target, cb) => {
    const t = target.trim().toLowerCase();
    if (!users.has(t)) return cb(null);
    const u = users.get(t);
    cb({ username: t, profile: u.profile, online: !!u.socketId });
  });

  // ─── Friends ───
  socket.on("add-friend", (friendName, cb) => {
    if (!username) return cb({ ok: false, error: "Not logged in" });
    const friend = friendName.trim().toLowerCase().slice(0, 20);
    if (!friend) return cb({ ok: false, error: "Enter a username" });
    if (friend === username) return cb({ ok: false, error: "That's you!" });
    if (!users.has(friend)) return cb({ ok: false, error: "User not found" });
    const me = users.get(username), them = users.get(friend);
    if (them.blocked.has(username)) return cb({ ok: false, error: "Can't add this user" });
    if (me.blocked.has(friend)) return cb({ ok: false, error: "Unblock this user first" });
    if (me.friends.has(friend)) return cb({ ok: false, error: "Already added" });
    me.friends.add(friend); them.friends.add(username);
    if (them.socketId) io.to(them.socketId).emit("friend-added", userPayload(username));
    saveData(); cb({ ok: true, friend: userPayload(friend) });
  });

  socket.on("block-user", (target, cb) => {
    if (!username) return cb({ ok: false });
    const t = target.trim().toLowerCase();
    if (!t || t === username || !users.has(t)) return cb({ ok: false });
    const me = users.get(username); me.blocked.add(t); me.friends.delete(t);
    const them = users.get(t); them.friends.delete(username);
    if (them.socketId) io.to(them.socketId).emit("friend-removed", username);
    saveData(); cb({ ok: true });
  });

  socket.on("unblock-user", (target, cb) => {
    if (!username) return cb({ ok: false });
    users.get(username).blocked.delete(target.trim().toLowerCase());
    saveData(); cb({ ok: true });
  });

  // ─── DM ───
  socket.on("load-chat", (fn, cb) => { if (!username) return; cb(chatHistory.get(getChatId(username, fn)) || []); });

  socket.on("send-message", ({ to, text }) => {
    if (!username || !to || !text) return;
    const s = text.trim().slice(0, 1000); if (!s) return;
    const me = users.get(username), them = users.get(to);
    if (!them || me.blocked.has(to) || them.blocked.has(username)) return;
    const cid = getChatId(username, to);
    if (!chatHistory.has(cid)) chatHistory.set(cid, []);
    const msg = { from: username, text: s, time: Date.now() };
    chatHistory.get(cid).push(msg);
    if (them.socketId) io.to(them.socketId).emit("new-message", { from: username, msg });
    socket.emit("new-message", { from: to, msg });
  });

  // ─── Groups ───
  socket.on("create-group", ({ name, members }, cb) => {
    if (!username) return cb({ ok: false, error: "Not logged in" });
    const gname = name.trim().slice(0, 30);
    if (!gname) return cb({ ok: false, error: "Group name is required" });
    if (!members || members.length === 0) return cb({ ok: false, error: "Add at least one member" });
    const ms = new Set([username]);
    for (const m of members) { const mt = m.trim().toLowerCase(); if (!users.has(mt)) return cb({ ok: false, error: `"${mt}" not found` }); if (!users.get(mt).blocked.has(username)) ms.add(mt); }
    const id = `g${groupIdCounter++}`;
    groups.set(id, { id, name: gname, creator: username, members: ms, avatar: null });
    chatHistory.set(`group:${id}`, []);
    const gi = { id, name: gname, members: Array.from(ms), memberCount: ms.size, avatar: null };
    for (const m of ms) { const u = users.get(m); if (u && u.socketId) { const s = io.sockets.sockets.get(u.socketId); if (s) s.join(`group:${id}`); io.to(u.socketId).emit("group-created", gi); } }
    saveData(); cb({ ok: true, group: gi });
  });

  socket.on("load-group-chat", (gid, cb) => { if (!username) return; const g = groups.get(gid); if (!g || !g.members.has(username)) return cb([]); cb(chatHistory.get(`group:${gid}`) || []); });

  socket.on("send-group-message", ({ groupId, text }) => {
    if (!username || !groupId || !text) return;
    const g = groups.get(groupId); if (!g || !g.members.has(username)) return;
    const s = text.trim().slice(0, 1000); if (!s) return;
    const cid = `group:${groupId}`;
    if (!chatHistory.has(cid)) chatHistory.set(cid, []);
    const msg = { from: username, text: s, time: Date.now() };
    chatHistory.get(cid).push(msg);
    io.to(cid).emit("new-group-message", { groupId, msg });
  });

  socket.on("add-group-member", ({ groupId, member }, cb) => {
    if (!username) return cb({ ok: false });
    const g = groups.get(groupId); if (!g || !g.members.has(username)) return cb({ ok: false, error: "Not in this group" });
    const mt = member.trim().toLowerCase();
    if (!users.has(mt)) return cb({ ok: false, error: "User not found" });
    if (g.members.has(mt)) return cb({ ok: false, error: "Already in group" });
    if (users.get(mt).blocked.has(username)) return cb({ ok: false, error: "Can't add this user" });
    g.members.add(mt);
    const u = users.get(mt);
    if (u && u.socketId) { const s = io.sockets.sockets.get(u.socketId); if (s) s.join(`group:${groupId}`); io.to(u.socketId).emit("group-created", { id: groupId, name: g.name, members: Array.from(g.members), memberCount: g.members.size, avatar: g.avatar }); }
    const sysMsg = { from: "__system", text: `${mt} was added by ${username}`, time: Date.now() };
    const cid = `group:${groupId}`;
    if (!chatHistory.has(cid)) chatHistory.set(cid, []);
    chatHistory.get(cid).push(sysMsg);
    io.to(cid).emit("new-group-message", { groupId, msg: sysMsg });
    io.to(cid).emit("group-members-updated", { groupId, members: Array.from(g.members) });
    saveData(); cb({ ok: true });
  });

  socket.on("leave-group", (groupId, cb) => {
    if (!username) return cb({ ok: false });
    const g = groups.get(groupId); if (!g || !g.members.has(username)) return cb({ ok: false });
    g.members.delete(username); socket.leave(`group:${groupId}`);
    const sysMsg = { from: "__system", text: `${username} left the group`, time: Date.now() };
    const cid = `group:${groupId}`;
    if (chatHistory.has(cid)) chatHistory.get(cid).push(sysMsg);
    io.to(cid).emit("new-group-message", { groupId, msg: sysMsg });
    io.to(cid).emit("group-members-updated", { groupId, members: Array.from(g.members) });
    if (g.members.size === 0) { groups.delete(groupId); chatHistory.delete(cid); }
    saveData(); cb({ ok: true });
  });

  // ─── Group Avatar ───
  socket.on("upload-group-avatar", ({ groupId, data, type }, cb) => {
    if (!username) return cb({ ok: false });
    const g = groups.get(groupId); if (!g || !g.members.has(username)) return cb({ ok: false, error: "Not in group" });
    const allowed = ["image/jpeg","image/png","image/gif","image/webp"];
    if (!allowed.includes(type)) return cb({ ok: false, error: "Only JPG, PNG, GIF, WEBP" });
    const buf = Buffer.from(data);
    if (buf.length > 4 * 1024 * 1024) return cb({ ok: false, error: "Max 4MB" });
    const ext = type.split("/")[1].replace("jpeg","jpg");
    const filename = `group_${groupId}_${Date.now()}.${ext}`;
    if (g.avatar) { const old = path.join(UPLOADS_DIR, path.basename(g.avatar)); if (fs.existsSync(old)) fs.unlinkSync(old); }
    fs.writeFileSync(path.join(UPLOADS_DIR, filename), buf);
    g.avatar = `/uploads/${filename}`;
    io.to(`group:${groupId}`).emit("group-avatar-updated", { groupId, avatar: g.avatar });
    saveData(); cb({ ok: true, avatar: g.avatar });
  });

  // ─── Calling ───
  socket.on("call-user", fwd("incoming-call"));
  socket.on("accept-call", fwd("call-accepted"));
  socket.on("decline-call", fwd("call-declined"));
  socket.on("end-call", fwd("call-ended"));

  // ─── WebRTC Signaling (Voice) ───
  socket.on("voice-offer", fwd("voice-offer"));
  socket.on("voice-answer", fwd("voice-answer"));
  socket.on("voice-ice", fwd("voice-ice"));

  // ─── WebRTC Signaling (Screen Share) ───
  socket.on("rtc-offer", fwd("rtc-offer"));
  socket.on("rtc-answer", fwd("rtc-answer"));
  socket.on("rtc-ice", fwd("rtc-ice"));
  socket.on("screen-started", fwd("screen-started"));
  socket.on("screen-stopped", fwd("screen-stopped"));

  // ─── YouTube Sync ───
  socket.on("yt-load", fwd("yt-load"));
  socket.on("yt-play", fwd("yt-play"));
  socket.on("yt-pause", fwd("yt-pause"));
  socket.on("yt-seek", fwd("yt-seek"));

  // ─── Chess ───
  socket.on("chess-new", fwd("chess-new"));
  socket.on("chess-move", fwd("chess-move"));
  socket.on("chess-resign", fwd("chess-resign"));

  // ─── Typing ───
  socket.on("typing", (to) => { if (!username || !to) return; const r = users.get(to); if (r && r.socketId) io.to(r.socketId).emit("typing", username); });
  socket.on("stop-typing", (to) => { if (!username || !to) return; const r = users.get(to); if (r && r.socketId) io.to(r.socketId).emit("stop-typing", username); });
  socket.on("group-typing", (gid) => { if (!username || !gid) return; socket.to(`group:${gid}`).emit("group-typing", { groupId: gid, username }); });
  socket.on("group-stop-typing", (gid) => { if (!username || !gid) return; socket.to(`group:${gid}`).emit("group-stop-typing", { groupId: gid, username }); });

  socket.on("disconnect", () => {
    if (!username) return;
    sockets.delete(socket.id);
    if (users.has(username)) { users.get(username).socketId = null; notifyFriendsStatus(username, false); }
  });
});

function notifyFriendsStatus(user, online) {
  const d = users.get(user); if (!d) return;
  for (const f of d.friends) { const fd = users.get(f); if (fd && fd.socketId) io.to(fd.socketId).emit("friend-status", { username: user, online }); }
}
function getFriendList(u) { const d = users.get(u); if (!d) return []; return Array.from(d.friends).map(f => userPayload(f)); }
function getGroupList(u) {
  const r = [];
  for (const [id, g] of groups) { if (g.members.has(u)) r.push({ id, name: g.name, members: Array.from(g.members), memberCount: g.members.size, avatar: g.avatar }); }
  return r;
}

const PORT = process.env.PORT || 3000;
server.listen(PORT, () => console.log(`Chat app running at http://localhost:${PORT}`));
