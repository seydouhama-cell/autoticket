// =============================================
// AUTOTICKET - SERVEUR AVEC PMAFRIK + AIRTEL SMS
// Niger - VERSION FINALE CORRIGEE
// 0% COMMISSION - 15 JOURS D'ESSAI
// =============================================
const express = require('express');
const mongoose = require('mongoose');
const cors = require('cors');
const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');
const axios = require('axios');
const crypto = require('crypto');
const multer = require('multer');
const pdfParse = require('pdf-parse');
require('dotenv').config();

const app = express();
const PORT = process.env.PORT || 3000;
const JWT_SECRET = process.env.JWT_SECRET || 'CHANGE-MOI-SUR-RENDER-SECRET-TRES-LONG';

const MONGODB_URI = process.env.MONGODB_URI;
if (!MONGODB_URI) {
  console.error('MONGODB_URI manquant');
  process.exit(1);
}
mongoose.connect(MONGODB_URI, {
  serverSelectionTimeoutMS: 30000,
  socketTimeoutMS: 45000,
  connectTimeoutMS: 30000
})
.then(() => console.log('Connecté à MongoDB Atlas'))
.catch(err => console.log('Erreur MongoDB:', err.message));

const FRONTEND_URL = (process.env.FRONTEND_URL || 'https://autoticket-maradi.vercel.app').replace(/\/$/, '');
const BACKEND_URL = (process.env.BACKEND_URL || 'https://autoticket-backend-ktsj.onrender.com').replace(/\/$/, '');
app.use(cors({
  origin: ['https://autoticket-maradi.vercel.app', 'https://autoticket-pi.vercel.app', FRONTEND_URL, BACKEND_URL, 'http://localhost:5500', 'http://127.0.0.1:5500'],
  methods: ['GET', 'POST', 'PUT', 'DELETE', 'OPTIONS'],
  allowedHeaders: ['Content-Type', 'Authorization', 'x-admin-key', 'x-pmaafrik-signature', 'x-signature', 'x-pma-signature', 'x-sms-secret'],
  credentials: true
}));
app.use(express.json({
  verify: (req, res, buf) => { req.rawBody = buf; }
}));
app.use(express.urlencoded({ extended: true }));

const mikrotikRoutes = require('./mikrotik/routes');
app.use('/api/mikrotik', mikrotikRoutes);

const PMA_BASE_URL = (process.env.PMA_BASE_URL || 'https://europe-west1-paiementmobileafrik.cloudfunctions.net/api').replace(/\/$/, '');
const PMA_PUBLIC_KEY = process.env.PMA_PUBLIC_KEY || '';
const PMA_SECRET = process.env.PMA_SECRET || '';
if (!PMA_PUBLIC_KEY || !PMA_SECRET) console.warn('Clés PMAfrik manquantes');

const storage = multer.memoryStorage();
const upload = multer({
  storage,
  limits: { fileSize: 5 * 1024 * 1024 },
  fileFilter: (req, file, cb) => {
    if (file.mimetype === 'application/pdf') cb(null, true);
    else cb(new Error('Seuls les fichiers PDF sont acceptés'), false);
  }
});

const User = require('./models/user');
const Product = require('./models/product');
const Ticket = require('./models/ticket');
const Order = require('./models/order');
const Withdrawal = require('./models/withdrawal');
const Subscription = require('./models/subscription');
const Zone = require('./models/zone');
const Profile = require('./models/profile');

const TicketsService = require('./mikrotik/tickets.service');
const RouterOSService = require('./mikrotik/routeros.service');

function zoneFilterForUser(userId) {
  return { $or: [{ userId: userId }, { ownerId: userId }, { owner: userId }] };
}

function cleanZone(z) {
  if (!z) return z;
  const o = z.toObject ? z.toObject() : { ...z };
  delete o.password;
  delete o.passwordEncrypt;
  delete o.routerPassword;
  delete o.routerPass;
  return o;
}

function auth(req, res, next) {
  try {
    const header = req.headers.authorization || '';
    const token = header.replace('Bearer ', '');
    if (!token) return next();
    const decoded = jwt.verify(token, JWT_SECRET);
    req.authUserId = decoded.id;
    next();
  } catch (e) {
    return res.status(401).json({ message: 'Token invalide' });
  }
}
function requireAuth(req, res, next) {
  if (!req.authUserId) return res.status(401).json({ message: 'Connexion requise' });
  next();
}
function requireAdmin(req, res, next) {
  if (!process.env.ADMIN_KEY || req.headers['x-admin-key'] !== process.env.ADMIN_KEY) {
    return res.status(403).json({ message: 'Accès admin refusé' });
  }
  next();
}

function pmaHeaders() {
  return { 'Content-Type': 'application/json', 'X-API-Key': PMA_PUBLIC_KEY, 'Authorization': `Bearer ${PMA_SECRET}` };
}

async function verifierStatutPMA(transactionId) {
  const r = await axios.get(`${PMA_BASE_URL}/v1/payments/${transactionId}`, {
    headers: pmaHeaders(),
    timeout: 15000
  });
  return r.data;
}

function statutEstPaye(data) {
  const s = (data?.status || data?.data?.status || data?.paymentStatus || '').toString().toLowerCase();
  if (['success', 'paid', 'completed', 'successful', 'succeeded'].includes(s)) return true;
  const simulated = data?.simulated === true || data?.data?.simulated === true;
  return simulated && process.env.PMA_SANDBOX_AUTO_CONFIRM === 'true';
}
function statutEstEchoue(data) {
  const s = (data?.status || data?.data?.status || data?.paymentStatus || '').toString().toLowerCase();
  return ['failed', 'cancelled', 'canceled', 'expired', 'rejected'].includes(s);
}

async function createMikrotikUser(userId, username, password, zoneId) {
  try {
    const user = await User.findById(userId);
    if (!user) return false;
    let zone;
    if (zoneId) zone = await Zone.findById(zoneId);
    else {
      const zones = await Zone.find({ ...zoneFilterForUser(userId), status: 'active' });
      zone = zones[0];
    }
    if (!zone) return false;
    const routeros = new RouterOSService({
      ip: zone.ip,
      port: zone.port,
      username: zone.username,
      password: zone.passwordEncrypt,
      ssl: zone.ssl || false,
      serverHotspot: zone.serverHotspot || 'hotspot'
    });
    const result = await routeros.createHotspotUser(username, password || '123456', 'ticket-24h');
    return result.success;
  } catch (error) {
    console.error('Erreur MikroTik:', error.message);
    return false;
  }
}

async function livrerTicket(order) {
  const locked = await Order.findOneAndUpdate(
    { _id: order._id, status: 'pending' },
    { $set: { status: 'processing' } },
    { new: true }
  );
  if (!locked) return await Order.findById(order._id);
  const ticket = await Ticket.findOneAndUpdate(
    { zoneId: locked.zoneId, profileId: locked.productId, etat: 'disponible' },
    { $set: { etat: 'reserve', dateVente: new Date(), clientPhone: locked.customerPhone } },
    { new: true }
  );
  if (!ticket) {
    locked.status = 'failed';
    await locked.save();
    return null;
  }
  ticket.etat = 'vendu';
  ticket.usedAt = new Date();
  await ticket.save();
  locked.status = 'paid';
  locked.ticketId = ticket._id;
  await locked.save();
  const user = await User.findById(locked.userId);
  if (user) {
    const montantCredite = (locked.meta && locked.meta.baseAmount) || locked.amount;
    user.balance = (user.balance || 0) + montantCredite;
    await user.save();
    console.log(`Vendeur crédité: +${montantCredite} FCFA`);
  }
  const mkUser = ticket.username || ticket.code;
  const mkPass = ticket.password || '123456';
  try { await createMikrotikUser(locked.userId, mkUser, mkPass, locked.zoneId); } catch(e) { console.log('MikroTik ignore:', e.message); }
  return locked;
}

async function confirmerCommande(order) {
  if (order.meta && order.meta.type === 'subscription') {
    const planDurations = { monthly: 30, quarterly: 90, semester: 180, yearly: 365 };
    const days = planDurations[order.meta.plan] || 30;
    await Subscription.findOneAndUpdate(
      { userId: order.userId },
      { $set: { status: 'active', plan: order.meta.plan, subscriptionStartDate: new Date(), subscriptionEndDate: new Date(Date.now() + days * 24 * 60 * 60 * 1000), amountPaid: order.amount } },
      { upsert: true, new: true }
    );
    order.status = 'paid';
    await order.save();
    return order;
  }
  return await livrerTicket(order);
}

app.get('/', (req, res) => {
  res.json({ message: 'AutoTicket avec PMAfrik' });
});

app.post('/api/auth/register', async (req, res) => {
  try {
    const { name, email, password, phone } = req.body;
    if (!name || !email || !password) return res.status(400).json({ message: 'Nom, email et mot de passe requis' });
    const existing = await User.findOne({ email: email.toLowerCase().trim() });
    if (existing) return res.status(409).json({ message: 'Cet email est déjà utilisé' });
    const hashedPassword = await bcrypt.hash(password, 10);
    const user = new User({ name, email: email.toLowerCase().trim(), password: hashedPassword, phone });
    await user.save();
    const subscription = new Subscription({
      userId: user._id,
      status: 'trial',
      subscriptionStartDate: new Date(),
      subscriptionEndDate: new Date(Date.now() + 15 * 24 * 60 * 60 * 1000),
      plan: 'trial',
      amountPaid: 0
    });
    await subscription.save();
    const token = jwt.sign({ id: user._id, email: user.email }, JWT_SECRET, { expiresIn: '7d' });
    res.status(201).json({ message: 'Compte créé', token, user: { id: user._id, name, email, phone, balance: user.balance || 0 } });
  } catch (error) {
    res.status(500).json({ message: 'Erreur', error: error.message });
  }
});

app.post('/api/auth/login', async (req, res) => {
  try {
    const { email, password } = req.body;
    const user = await User.findOne({ email: email?.toLowerCase().trim() });
    if (!user) return res.status(401).json({ message: 'Identifiants incorrects' });
    const isValid = await bcrypt.compare(password, user.password);
    if (!isValid) return res.status(401).json({ message: 'Identifiants incorrects' });
    const token = jwt.sign({ id: user._id, email: user.email }, JWT_SECRET, { expiresIn: '7d' });
    res.json({ message: 'Connexion réussie !', token, user: { id: user._id, name: user.name, email: user.email, phone: user.phone, balance: user.balance || 0 } });
  } catch (error) {
    res.status(500).json({ message: 'Erreur', error: error.message });
  }
});
app.delete('/api/auth/me', auth, requireAuth, async (req, res) => {
  try {
    const { password } = req.body;
    if (!password) return res.status(400).json({ message: 'Mot de passe requis pour supprimer le compte' });
    const user = await User.findById(req.authUserId);
    if (!user) return res.status(404).json({ message: 'Utilisateur non trouvé' });
    const isValid = await bcrypt.compare(password, user.password);
    if (!isValid) return res.status(401).json({ message: 'Mot de passe incorrect' });
    if ((user.balance || 0) > 0) return res.status(400).json({ message: `Tu as encore ${user.balance} FCFA sur ton compte. Retire ton argent avant de supprimer ton compte.` });
    const zones = await Zone.find(zoneFilterForUser(user._id));
    const zoneIds = zones.map(z => z._id);
    await Ticket.deleteMany({ $or: [{ userId: user._id }, { zoneId: { $in: zoneIds } }] });
    await Product.deleteMany({ userId: user._id });
    await Order.deleteMany({ userId: user._id });
    await Withdrawal.deleteMany({ userId: user._id });
    await Subscription.deleteMany({ userId: user._id });
    await Zone.deleteMany(zoneFilterForUser(user._id));
    await User.findByIdAndDelete(user._id);
    res.json({ success: true, message: 'Compte supprimé définitivement' });
  } catch (e) { res.status(500).json({ message: 'Erreur', error: e.message }); }
});

app.get('/api/zones/:id', auth, async (req, res) => {
  try {
    const id = req.params.id;
    let zone = null;
    try { zone = await Zone.findById(id).lean(); } catch (e) { zone = null; }
    if (zone) return res.json({ success: true, zone: cleanZone(zone) });
    if (!req.authUserId) return res.status(401).json({ message: 'Connexion requise' });
    if (String(req.authUserId) !== String(id)) return res.status(403).json({ message: 'Pas autorisé' });
    const zones = await Zone.find(zoneFilterForUser(id)).lean();
    res.json(zones.map(cleanZone));
  } catch (e) { res.status(500).json({ message: 'Erreur', error: e.message }); }
});

app.get('/api/zones', auth, requireAuth, async (req, res) => {
  try {
    const zones = await Zone.find(zoneFilterForUser(req.authUserId)).lean();
    res.json(zones.map(cleanZone));
  } catch (e) { res.status(500).json({ message: 'Erreur', error: e.message }); }
});

app.post('/api/zones', auth, requireAuth, async (req, res) => {
  try {
    const ownerId = req.authUserId;
    const zone = new Zone({ ...req.body, userId: ownerId, ownerId: ownerId, owner: ownerId, status: req.body.status || 'active' });
    await zone.save();
    res.status(201).json(cleanZone(zone));
  } catch (e) { res.status(500).json({ message: 'Erreur', error: e.message }); }
});

app.put('/api/zones/:id', auth, requireAuth, async (req, res) => {
  try {
    const existing = await Zone.findById(req.params.id);
    if (!existing) return res.status(404).json({ message: 'Zone introuvable' });
    const owner = String(existing.userId || existing.ownerId || existing.owner || '');
    if (owner && owner !== String(req.authUserId)) return res.status(403).json({ message: 'Pas autorisé' });
    const body = { ...req.body };
    delete body.userId; delete body.ownerId; delete body.owner;
    const zone = await Zone.findByIdAndUpdate(req.params.id, body, { new: true }).lean();
    res.json(cleanZone(zone));
  } catch (e) { res.status(500).json({ message: 'Erreur', error: e.message }); }
});

app.delete('/api/zones/:id', auth, requireAuth, async (req, res) => {
  try {
    const existing = await Zone.findById(req.params.id);
    if (!existing) return res.status(404).json({ message: 'Zone introuvable' });
    const owner = String(existing.userId || existing.ownerId || existing.owner || '');
    if (owner && owner !== String(req.authUserId)) return res.status(403).json({ message: 'Pas autorisé' });
    await Zone.findByIdAndDelete(req.params.id);
    res.json({ success: true, message: 'Zone supprimée' });
  } catch (e) { res.status(500).json({ message: 'Erreur', error: e.message }); }
});

app.post('/api/products', auth, requireAuth, async (req, res) => {
  try {
    const { zoneId, name, price, duration, profileName } = req.body;
    const ownerId = req.authUserId;
    if (!name || !price || !duration) return res.status(400).json({ message: 'Tous les champs sont requis' });
    if (!zoneId) return res.status(400).json({ message: 'Sélectionne une zone avant de créer un forfait' });
    const zone = await Zone.findById(zoneId);
    if (!zone) return res.status(404).json({ message: 'Zone introuvable' });
    const zoneOwner = String(zone.userId || zone.ownerId || zone.owner || '');
    if (zoneOwner && zoneOwner !== String(ownerId)) return res.status(403).json({ message: 'Cette zone ne t appartient pas' });
    if (Number(price) <= 0) return res.status(400).json({ message: 'Prix invalide' });
    const product = new Product({ userId: ownerId, zoneId, name, price, duration, profileName: profileName || '', isActive: true });
    await product.save();
    res.status(201).json({ success: true, message: 'Forfait ajouté', product });
  } catch (error) {
    res.status(500).json({ message: 'Erreur', error: error.message });
  }
});

app.get('/api/products/by-zone/:zoneId', async (req, res) => {
  try {
    const zone = await Zone.findById(req.params.zoneId);
    if (!zone) return res.status(404).json({ message: 'Zone introuvable' });
    const products = await Product.find({ zoneId: req.params.zoneId, isActive: true });
    res.json(products);
  } catch (e) {
    res.status(500).json({ message: 'Erreur', error: e.message });
  }
});

app.get('/api/products/:userId', auth, requireAuth, async (req, res) => {
  try {
    if (String(req.authUserId) !== String(req.params.userId)) return res.status(403).json({ message: 'Pas autorisé' });
    const filter = { userId: req.params.userId };
    if (req.query.zoneId) filter.zoneId = req.query.zoneId;
    const products = await Product.find(filter);
    res.json(products);
  } catch (e) { res.status(500).json({ message: 'Erreur', error: e.message }); }
});

app.delete('/api/products/:id', auth, requireAuth, async (req, res) => {
  try {
    const prod = await Product.findById(req.params.id);
    if (!prod) return res.status(404).json({ message: 'Forfait introuvable' });
    if (String(prod.userId) !== String(req.authUserId)) return res.status(403).json({ message: 'Pas autorisé' });
    await Product.findByIdAndDelete(req.params.id);
    res.json({ success: true, message: 'Forfait supprimé' });
  } catch (e) { res.status(500).json({ message: 'Erreur', error: e.message }); }
});

app.post('/api/tickets/bulk', auth, requireAuth, async (req, res) => {
  try {
    const { codes, productId, zoneId } = req.body;
    const ownerId = req.authUserId;
    if (!codes || codes.length === 0) return res.status(400).json({ message: 'Aucun code' });
    if (!zoneId || !productId) return res.status(400).json({ message: 'Sélectionne une zone et un forfait avant l import' });
    const product = await Product.findById(productId);
    if (!product) return res.status(404).json({ message: 'Forfait introuvable' });
    if (String(product.zoneId) !== String(zoneId)) return res.status(400).json({ message: 'Ce forfait n appartient pas à cette zone' });
    const tickets = codes.map(code => {
      const c = code.trim();
      return { userId: ownerId, zoneId, code: c, productId, profileId: productId, username: c.substring(0, 4), password: c.substring(4, 8), etat: 'disponible', source: 'bulk' };
    });
    const inserted = await Ticket.insertMany(tickets);
    res.json({ message: `${inserted.length} tickets importés`, tickets: inserted });
  } catch (error) { res.status(500).json({ message: 'Erreur', error: error.message }); }
});

app.get('/api/tickets/:userId', auth, requireAuth, async (req, res) => {
  try {
    if (String(req.authUserId) !== String(req.params.userId)) return res.status(403).json({ message: 'Pas autorisé' });
    const zones = await Zone.find(zoneFilterForUser(req.params.userId));
    const zoneIds = zones.map(z => z._id);
    const zoneId = req.query.zoneId;
    const zoneFilter = zoneId && zoneIds.map(String).includes(String(zoneId)) ? zoneId : { $in: zoneIds };
    const tickets = await Ticket.find({ zoneId: zoneFilter, etat: 'disponible' });
    res.json({ total: tickets.length, tickets });
  } catch (error) { res.status(500).json({ message: 'Erreur', error: error.message }); }
});

app.post('/api/tickets/import-pdf', auth, requireAuth, upload.single('file'), async (req, res) => {
  try {
    const { productId, zoneId } = req.body;
    const ownerId = req.authUserId;
    if (!req.file) return res.status(400).json({ message: 'Aucun fichier PDF envoyé' });
    if (!productId || !zoneId) return res.status(400).json({ message: 'productId et zoneId requis' });
    const zone = await Zone.findById(zoneId);
    if (!zone) return res.status(404).json({ message: 'Zone non trouvée' });
    const product = await Product.findById(productId);
    if (!product) return res.status(404).json({ message: 'Forfait introuvable' });
    if (String(product.zoneId) !== String(zoneId)) return res.status(400).json({ message: 'Ce forfait n appartient pas à cette zone' });
    const data = await pdfParse(req.file.buffer);
    const text = data.text;
    const lines = text.split('\n').map(l => l.trim()).filter(l => l.length > 0);
    const codes = [...new Set(lines.filter(l => /^[a-z]{4}\d{4}$/.test(l)))];
    if (codes.length === 0) return res.status(400).json({ message: 'Aucun code valide', preview: text.slice(0, 500) });
    const existing = await Ticket.find({ code: { $in: codes } });
    const existingSet = new Set(existing.map(t => t.code));
    const newCodes = codes.filter(c => !existingSet.has(c));
    let inserted = [];
    if (newCodes.length > 0) {
      inserted = await Ticket.insertMany(newCodes.map(code => ({ userId: ownerId, zoneId, productId, profileId: productId, price: product.price, code, username: code.substring(0, 4), password: code.substring(4, 8), etat: 'disponible', source: 'import' })));
    }
    let reattached = 0;
    const toFix = existing.filter(t => t.etat === 'disponible' && (String(t.productId) !== String(productId) || String(t.zoneId) !== String(zoneId)));
    if (toFix.length > 0) {
      const r = await Ticket.updateMany(
        { _id: { $in: toFix.map(t => t._id) }, etat: 'disponible' },
        { $set: { userId: ownerId, zoneId, productId, profileId: productId, price: product.price } }
      );
      reattached = r.modifiedCount || toFix.length;
    }
    res.json({ success: true, message: `${inserted.length} tickets importés, ${reattached} rattachés au forfait`, total: codes.length, imported: inserted.length, reattached, duplicates: codes.length - newCodes.length, tickets: inserted });
  } catch (error) { res.status(500).json({ message: 'Erreur import', error: error.message }); }
});

app.get('/api/stats/:userId', auth, requireAuth, async (req, res) => {
  try {
    if (String(req.authUserId) !== String(req.params.userId)) return res.status(403).json({ message: 'Pas autorisé' });
    const userId = req.params.userId;
    const startToday = new Date(); startToday.setHours(0, 0, 0, 0);
    let orders = await Order.find({ userId, status: 'paid' });
    let todayOrders = orders.filter(o => new Date(o.createdAt) >= startToday);
    const userZones = await Zone.find(zoneFilterForUser(userId));
    let zoneIds = userZones.map(z => z._id);
    const zoneId = req.query.zoneId;
    if (zoneId && zoneIds.map(String).includes(String(zoneId))) {
      zoneIds = [zoneId];
      orders = orders.filter(o => String(o.zoneId) === String(zoneId));
      todayOrders = orders.filter(o => new Date(o.createdAt) >= startToday);
    }
    const tickets = await Ticket.countDocuments({ zoneId: { $in: zoneIds }, etat: 'disponible' });
    const user = await User.findById(userId);
    res.json({
      today: { count: todayOrders.length, revenue: todayOrders.reduce((s, o) => s + o.amount, 0) },
      total: { count: orders.length, revenue: orders.reduce((s, o) => s + o.amount, 0) },
      availableTickets: tickets,
      balance: user ? user.balance : 0
    });
  } catch (error) { res.status(500).json({ message: 'Erreur', error: error.message }); }
});

app.get('/api/stats/advanced/:userId/:period', auth, requireAuth, async (req, res) => {
  try {
    if (String(req.authUserId) !== String(req.params.userId)) return res.status(403).json({ message: 'Pas autorisé' });
    const userId = req.params.userId;
    const period = parseInt(req.params.period) || 30;
    const filter = { userId, status: 'paid', createdAt: { $gte: new Date(Date.now() - period * 24 * 60 * 60 * 1000) } };
    if (req.query.zoneId) filter.zoneId = req.query.zoneId;
    const orders = await Order.find(filter).sort({ createdAt: 1 });
    const days = [], labels = [], sales = [], revenues = [];
    const now = new Date();
    for (let i = period - 1; i >= 0; i--) {
      const date = new Date(now); date.setDate(date.getDate() - i); date.setHours(0, 0, 0, 0);
      days.push(date.toISOString().split('T')[0]);
      labels.push(date.toLocaleDateString('fr-FR', { day: '2-digit', month: 'short' }));
      sales.push(0); revenues.push(0);
    }
    orders.forEach(order => {
      const d = new Date(order.createdAt); d.setHours(0, 0, 0, 0);
      const idx = days.indexOf(d.toISOString().split('T')[0]);
      if (idx !== -1) { sales[idx] += 1; revenues[idx] += order.amount; }
    });
    const productStats = {};
    orders.forEach(o => {
      if (!o.productId) return;
      const pid = o.productId.toString();
      if (!productStats[pid]) productStats[pid] = { count: 0, amount: 0 };
      productStats[pid].count += 1; productStats[pid].amount += o.amount;
    });
    const products = await Product.find({ _id: { $in: Object.keys(productStats) } });
    const map = {}; products.forEach(p => map[p._id.toString()] = p.name);
    const productData = Object.keys(productStats).map(id => ({ name: map[id] || 'Forfait', count: productStats[id].count, amount: productStats[id].amount }));
    res.json({ labels, sales, revenues, products: productData, summary: { totalSales: sales.reduce((a, b) => a + b, 0), totalRevenue: revenues.reduce((a, b) => a + b, 0), avgRevenue: 0, bestDay: labels[sales.indexOf(Math.max(...sales))] || '-' } });
  } catch (error) { res.status(500).json({ message: 'Erreur', error: error.message }); }
});

app.get('/api/commissions/:userId', auth, requireAuth, async (req, res) => {
  try {
    if (String(req.authUserId) !== String(req.params.userId)) return res.status(403).json({ message: 'Pas autorisé' });
    const withdrawals = await Withdrawal.find({ userId: req.params.userId, status: 'completed' });
    res.json({ totalCommission: 0, totalWithdrawn: withdrawals.reduce((s, w) => s + w.amount, 0), count: withdrawals.length, withdrawals: withdrawals.slice(0, 20) });
  } catch (e) { res.status(500).json({ message: 'Erreur', error: e.message }); }
});

app.post('/api/withdrawals', auth, requireAuth, async (req, res) => {
  try {
    const { amount, phone, method } = req.body;
    const ownerId = req.authUserId;
    const user = await User.findById(ownerId);
    if (!user) return res.status(404).json({ message: 'Utilisateur non trouvé' });
    if (!amount || amount < 1000) return res.status(400).json({ message: 'Minimum 1000 FCFA' });
    if (amount > user.balance) return res.status(400).json({ message: 'Solde insuffisant' });
    user.balance -= amount;
    await user.save();
    const withdrawal = new Withdrawal({ userId: ownerId, amount, feeAmount: 0, commissionAmount: 0, netAmount: amount, phone, method, status: 'pending', transactionId: `WTD-${Date.now()}-${Math.floor(Math.random() * 10000)}` });
    await withdrawal.save();
    res.json({ success: true, amount, fees: 0, commission: 0, netAmount: amount, newBalance: user.balance, transactionId: withdrawal.transactionId, message: 'Demande de retrait en attente de validation' });
  } catch (e) { res.status(500).json({ message: 'Erreur', error: e.message }); }
});

app.post('/api/payment/initiate', async (req, res) => {
  try {
    let { userId, productId, customerPhone, zoneId: bodyZoneId } = req.body;
    if (!userId && bodyZoneId) { try { const z = await Zone.findById(bodyZoneId); if (z) userId = z.userId || z.ownerId || z.owner; } catch (e) {} }
    if (!userId && productId) { try { const p = await Product.findById(productId); if (p) userId = p.userId; } catch (e) {} }
    if (!userId || !productId || !customerPhone) return res.status(400).json({ message: 'Tous les champs sont requis' });
    const product = await Product.findOne({ _id: productId, userId });
    if (!product) return res.status(404).json({ message: 'Forfait non trouvé' });
    if (product.zoneId && bodyZoneId && String(product.zoneId) !== String(bodyZoneId)) return res.status(400).json({ message: 'Ce forfait n appartient pas à cette zone' });
    const zoneId = product.zoneId || bodyZoneId;
    if (!zoneId) return res.status(400).json({ message: 'Aucune zone associée' });
    const ticketDispo = await Ticket.countDocuments({ zoneId, profileId: productId, etat: 'disponible' });
    if (ticketDispo === 0) return res.status(400).json({ message: 'Plus de tickets disponibles' });
    if (!PMA_PUBLIC_KEY || !PMA_SECRET) return res.status(500).json({ message: 'Clés PMAfrik manquantes sur Render' });
    const order = new Order({ userId, zoneId, productId, customerPhone, amount: product.price, status: 'pending', transactionId: `PMA-${Date.now()}-${Math.floor(Math.random() * 10000)}` });
    await order.save();
    const pmaRes = await axios.post(`${PMA_BASE_URL}/api/v1/pay`, {
      amount: product.price,
      currency: 'XOF',
      customerPhone,
      callbackUrl: `${BACKEND_URL}/api/payment/webhook-pma`,
      returnUrl: `${FRONTEND_URL}/achat.html?orderId=${order._id}`,
      reference: order.transactionId,
      description: `AutoTicket - ${product.name}`
    }, { headers: pmaHeaders(), timeout: 30000 });
    const data = pmaRes.data;
    console.log('Réponse création PMA:', JSON.stringify(data));
    const paymentUrl = data.paymentUrl || data.url || data.checkoutUrl || data.data?.paymentUrl;
    const paymentId = data.transactionId || data.id || data.paymentId || data.data?.transactionId || data.data?.id;
    if (!paymentUrl) {
      order.status = 'failed'; await order.save();
      return res.status(500).json({ success: false, message: 'PMAfrik n a pas renvoyé de paymentUrl', data });
    }
    order.paymentId = paymentId;
    await order.save();
    return res.json({ success: true, paymentUrl, paymentId, orderId: order._id });
  } catch (error) {
    console.error('Erreur PMAfrik:', error.response?.data || error.message);
    return res.status(500).json({ success: false, message: 'Erreur initiation paiement', error: error.response?.data || error.message });
  }
});

app.get('/api/payment/status/:orderId', async (req, res) => {
  try {
    let order = await Order.findById(req.params.orderId);
    if (!order) return res.status(404).json({ message: 'Commande non trouvée' });

    if (order.status === 'pending' && order.paymentId && !(order.meta && order.meta.method === 'airtel_sms')) {
      try {
        const data = await verifierStatutPMA(order.paymentId);
        console.log('Statut PMA:', JSON.stringify(data));
        if (statutEstPaye(data)) {
          order = await confirmerCommande(order);
        } else if (statutEstEchoue(data)) {
          order.status = 'failed';
          await order.save();
        }
      } catch (e) {
        console.log('Vérif statut PMA échouée:', e.response?.data || e.message);
      }
    }

    if (order && order.status === 'paid') {
      const ticket = order.ticketId ? await Ticket.findById(order.ticketId) : null;
      return res.json({
        status: 'paid',
        ticket: ticket ? {
          code: ticket.code,
          username: ticket.username || ticket.code?.substring(0, 4),
          password: ticket.password || ticket.code?.substring(4, 8)
        } : null,
        amount: order.amount
      });
    }
    if (!order || order.status === 'failed') return res.json({ status: 'failed', message: 'Paiement échoué' });
    res.json({ status: 'pending', message: 'En attente de confirmation' });
  } catch (e) { res.status(500).json({ message: 'Erreur', error: e.message }); }
});

app.get('/api/payment/pma-status/:transactionId', async (req, res) => {
  try {
    const data = await verifierStatutPMA(req.params.transactionId);
    res.json(data);
  } catch (e) {
    res.status(e.response?.status || 500).json({ message: e.message, data: e.response?.data });
  }
});

app.post('/api/payment/webhook-pma', async (req, res) => {
  try {
    console.log('WEBHOOK PMA REÇU', JSON.stringify(req.headers), JSON.stringify(req.body));
    const signature = req.headers['x-pmaafrik-signature'] || req.headers['x-signature'] || req.headers['x-pma-signature'];
    const raw = req.rawBody ? req.rawBody.toString() : JSON.stringify(req.body);
    if (signature && PMA_SECRET) {
      const expected = crypto.createHmac('sha256', PMA_SECRET).update(raw).digest('hex');
      const sigBuf = Buffer.from(signature);
      const expBuf = Buffer.from(expected);
      if (sigBuf.length !== expBuf.length || !crypto.timingSafeEqual(sigBuf, expBuf)) {
        console.log('Signature reçue:', signature, 'attendue:', expected);
        return res.status(401).send('Bad signature');
      }
    }
    const { reference, transactionId, paymentId, id, status } = req.body;
    let order = null;
    if (reference) order = await Order.findOne({ transactionId: reference });
    const pid = transactionId || paymentId || id;
    if (!order && pid) order = await Order.findOne({ paymentId: pid });
    if (!order && reference) order = await Order.findById(reference).catch(() => null);
    if (!order) return res.status(404).json({ message: 'Commande non trouvée' });
    if (order.status === 'paid') return res.json({ success: true, message: 'Déjà confirmé' });

    let paye = ['success', 'paid', 'completed', 'successful', 'succeeded'].includes((status || req.body.paymentStatus || '').toString().toLowerCase());
    const idAVerifier = pid || order.paymentId;
    if (idAVerifier) {
      try {
        const data = await verifierStatutPMA(idAVerifier);
        console.log('Vérif webhook PMA:', JSON.stringify(data));
        paye = statutEstPaye(data);
        if (statutEstEchoue(data)) {
          order.status = 'failed'; await order.save();
          return res.json({ success: false, message: 'Paiement échoué' });
        }
      } catch (e) { console.log('Vérif PMA échouée:', e.response?.data || e.message); }
    }
    if (paye) {
      await confirmerCommande(order);
      return res.json({ success: true, message: 'Paiement confirmé' });
    }
    return res.json({ ok: true, message: 'Pas encore confirmé chez PMA' });
  } catch (error) {
    console.error('Erreur webhook:', error.message);
    res.status(500).json({ message: 'Erreur webhook' });
  }
});

app.post('/api/payment/webhook', (req, res, next) => { req.url = '/api/payment/webhook-pma'; app.handle(req, res, next); });

app.post('/api/subscription/pay', auth, requireAuth, async (req, res) => {
  try {
    const { plan, phone } = req.body;
    const ownerId = req.authUserId;
    const planDurations = { monthly: 30, quarterly: 90, semester: 180, yearly: 365 };
    const planPrices = { monthly: 5000, quarterly: 13000, semester: 24000, yearly: 45000 };
    if (!planDurations[plan]) return res.status(400).json({ message: 'Plan invalide' });
    if (!phone) return res.status(400).json({ message: 'Téléphone requis' });
    if (!PMA_PUBLIC_KEY || !PMA_SECRET) return res.status(500).json({ message: 'Clés PMAfrik manquantes' });
    const order = new Order({ userId: ownerId, zoneId: null, productId: null, customerPhone: phone, amount: planPrices[plan], status: 'pending', transactionId: `SUB-${Date.now()}-${Math.floor(Math.random() * 10000)}`, meta: { type: 'subscription', plan } });
    await order.save();
    const pmaRes = await axios.post(`${PMA_BASE_URL}/api/v1/pay`, {
      amount: planPrices[plan],
      currency: 'XOF',
      customerPhone: phone,
      callbackUrl: `${BACKEND_URL}/api/payment/webhook-pma`,
      returnUrl: `${FRONTEND_URL}/dashboard.html?sub=success`,
      reference: order.transactionId,
      description: `AutoTicket Abonnement - ${plan}`
    }, { headers: pmaHeaders(), timeout: 30000 });
    const data = pmaRes.data;
    console.log('Réponse création PMA abonnement:', JSON.stringify(data));
    const paymentUrl = data.paymentUrl || data.url || data.checkoutUrl || data.data?.paymentUrl;
    if (!paymentUrl) { order.status = 'failed'; await order.save(); return res.status(500).json({ success: false, message: 'PMAfrik n a pas renvoyé de paymentUrl', data }); }
    order.paymentId = data.transactionId || data.id || data.paymentId || data.data?.transactionId || data.data?.id;
    await order.save();
    return res.json({ success: true, paymentUrl, paymentId: order.paymentId, orderId: order._id, amount: planPrices[plan] });
  } catch (e) { res.status(500).json({ message: 'Erreur', error: e.response?.data || e.message }); }
});

app.get('/api/subscription/:userId', auth, requireAuth, async (req, res) => {
  try {
    if (String(req.authUserId) !== String(req.params.userId)) return res.status(403).json({ message: 'Pas autorisé' });
    let sub = await Subscription.findOne({ userId: req.params.userId });
    if (!sub) {
      sub = new Subscription({
        userId: req.params.userId,
        status: 'trial',
        subscriptionStartDate: new Date(),
        subscriptionEndDate: new Date(Date.now() + 15 * 24 * 60 * 60 * 1000),
        plan: 'trial',
        amountPaid: 0
      });
      await sub.save();
    }
    const now = new Date();
    let status = sub.status;
    let daysLeft = 0;
    if (status === 'active' || status === 'trial') {
      if (sub.subscriptionEndDate && now > sub.subscriptionEndDate) {
        status = 'expired'; sub.status = 'expired'; await sub.save();
      } else {
        daysLeft = Math.ceil((sub.subscriptionEndDate - now) / (1000 * 60 * 60 * 24));
      }
    }
    if (status === 'expired' && sub.subscriptionEndDate && now < sub.subscriptionEndDate) {
      status = 'trial'; sub.status = 'trial'; await sub.save();
      daysLeft = Math.ceil((sub.subscriptionEndDate - now) / (1000 * 60 * 60 * 24));
    }
    res.json({ status, daysLeft, subscriptionEndDate: sub.subscriptionEndDate, plan: sub.plan || 'monthly', isActive: status === 'active' || status === 'trial' });
  } catch (e) { res.status(500).json({ message: 'Erreur', error: e.message }); }
});

app.get('/api/settings/airtel', auth, requireAuth, async (req, res) => {
  try {
    const user = await User.findById(req.authUserId).select('+smsSecret');
    if (!user) return res.status(404).json({ message: 'Utilisateur non trouvé' });
    res.json({
      airtelNumber: user.airtelNumber || '',
      smsSecret: user.smsSecret || '',
      webhookUrl: `${BACKEND_URL}/api/payment/sms-airtel`
    });
  } catch (e) { res.status(500).json({ message: 'Erreur', error: e.message }); }
});

app.post('/api/settings/airtel', auth, requireAuth, async (req, res) => {
  try {
    const airtelNumber = (req.body.airtelNumber || '').toString().replace(/\D/g, '');
    if (!/^\d{8}$/.test(airtelNumber)) return res.status(400).json({ message: 'Numéro Airtel invalide, 8 chiffres requis' });
    const user = await User.findById(req.authUserId).select('+smsSecret');
    if (!user) return res.status(404).json({ message: 'Utilisateur non trouvé' });
    user.airtelNumber = airtelNumber;
    if (!user.smsSecret) user.smsSecret = crypto.randomBytes(16).toString('hex');
    await user.save();
    res.json({
      success: true,
      airtelNumber: user.airtelNumber,
      smsSecret: user.smsSecret,
      webhookUrl: `${BACKEND_URL}/api/payment/sms-airtel`
    });
  } catch (e) { res.status(500).json({ message: 'Erreur', error: e.message }); }
});

app.post('/api/payment/airtel/initiate', async (req, res) => {
  try {
    let { userId, productId, customerPhone, zoneId: bodyZoneId } = req.body;
    if (!userId && bodyZoneId) { try { const z = await Zone.findById(bodyZoneId); if (z) userId = z.userId || z.ownerId || z.owner; } catch (e) {} }
    if (!userId && productId) { try { const p = await Product.findById(productId); if (p) userId = p.userId; } catch (e) {} }
    if (!userId || !productId || !customerPhone) return res.status(400).json({ message: 'Tous les champs sont requis' });
    const product = await Product.findOne({ _id: productId, userId });
    if (!product) return res.status(404).json({ message: 'Forfait non trouvé' });
    if (product.zoneId && bodyZoneId && String(product.zoneId) !== String(bodyZoneId)) return res.status(400).json({ message: 'Ce forfait n appartient pas à cette zone' });
    const zoneId = product.zoneId || bodyZoneId;
    if (!zoneId) return res.status(400).json({ message: 'Aucune zone associée' });
    const ticketDispo = await Ticket.countDocuments({ zoneId, profileId: productId, etat: 'disponible' });
    if (ticketDispo === 0) return res.status(400).json({ message: 'Plus de tickets disponibles' });
    const seller = await User.findById(userId);
    if (!seller || !seller.airtelNumber) return res.status(400).json({ message: 'Ce vendeur n a pas encore configuré son numéro Airtel Money' });

    const depuis = new Date(Date.now() - 2 * 60 * 60 * 1000);
    const enAttente = await Order.find({ userId, status: 'pending', 'meta.method': 'airtel_sms', createdAt: { $gte: depuis } }).select('amount');
    const pris = new Set(enAttente.map(o => o.amount));
    let code = null;
    for (let i = 1; i <= 99; i++) {
      const candidat = product.price + i;
      if (!pris.has(candidat)) { code = i; break; }
    }
    if (code === null) return res.status(503).json({ message: 'Trop de commandes en attente, réessayez dans quelques minutes' });

    const amountToPay = product.price + code;
    const order = new Order({
      userId, zoneId, productId, customerPhone,
      amount: amountToPay, status: 'pending',
      transactionId: `AIR-${Date.now()}-${Math.floor(Math.random() * 10000)}`,
      meta: { method: 'airtel_sms', baseAmount: product.price, code }
    });
    await order.save();
    return res.json({ success: true, orderId: order._id, amountToPay, baseAmount: product.price, receiverNumber: seller.airtelNumber });
  } catch (error) {
    console.error('Erreur Airtel initiate:', error.message);
    return res.status(500).json({ success: false, message: 'Erreur initiation Airtel', error: error.message });
  }
});

app.post('/api/payment/sms-airtel', async (req, res) => {
  try {
    const secret = req.headers['x-sms-secret'] || '';
    if (!secret) return res.status(403).json({ message: 'Secret manquant' });
    const seller = await User.findOne({ smsSecret: secret }).select('+smsSecret');
    if (!seller) return res.status(403).json({ message: 'Secret invalide' });

    const from = (req.body.from || req.body.sender || '').toString();
    const message = (req.body.message || req.body.text || req.body.body || '').toString();
    console.log('SMS RECU vendeur:', seller.email, '| DE:', from, '|', message);
    if (from && !from.toUpperCase().includes('AIRTELMONEY')) {
      return res.json({ ok: true, ignore: 'expediteur' });
    }
    const m = message.match(/recu\s+([\d\s]+)\s*FCFA\s+venant de\s+(\d+)/i);
    if (!m) return res.json({ ok: true, ignore: 'pas une reception Airtel Money' });
    const amount = parseInt(m[1].replace(/\s/g, ''), 10);
    const senderPhone = m[2];
    const txnMatch = message.match(/transaction\s+([A-Z0-9.]+)/i);
    const txnId = txnMatch ? txnMatch[1] : null;

    if (txnId) {
      const deja = await Order.findOne({ paymentId: txnId });
      if (deja) return res.json({ ok: true, ignore: 'transaction deja traitee' });
    }
    const depuis = new Date(Date.now() - 2 * 60 * 60 * 1000);
    const order = await Order.findOne({
      userId: seller._id,
      status: 'pending', amount,
      'meta.method': 'airtel_sms',
      createdAt: { $gte: depuis }
    }).sort({ createdAt: 1 });
    if (!order) {
      console.log('SMS Airtel sans commande correspondante:', seller.email, amount, senderPhone);
      return res.json({ ok: true, ignore: 'aucune commande pour ce montant', amount });
    }
    order.paymentId = txnId;
    order.meta = { ...order.meta, senderPhone, smsText: message };
    await order.save();
    const confirmed = await confirmerCommande(order);
    console.log('Commande Airtel confirmee:', order._id, amount, senderPhone);
    return res.json({ success: true, orderId: order._id, status: confirmed ? confirmed.status : 'failed' });
  } catch (error) {
    console.error('Erreur SMS Airtel:', error.message);
    return res.status(500).json({ message: 'Erreur SMS', error: error.message });
  }
});
app.get('/api/settings/wave', auth, requireAuth, async (req, res) => {
  try {
    const user = await User.findById(req.authUserId).select('+smsSecret');
    if (!user) return res.status(404).json({ message: 'Utilisateur non trouvé' });
    res.json({
      waveNumber: user.waveNumber || '',
      smsSecret: user.smsSecret || '',
      webhookUrl: `${BACKEND_URL}/api/payment/notif-wave`
    });
  } catch (e) { res.status(500).json({ message: 'Erreur', error: e.message }); }
});

app.post('/api/settings/wave', auth, requireAuth, async (req, res) => {
  try {
    const waveNumber = (req.body.waveNumber || '').toString().replace(/\D/g, '');
    if (!/^\d{8}$/.test(waveNumber)) return res.status(400).json({ message: 'Numéro Wave invalide, 8 chiffres requis' });
    const user = await User.findById(req.authUserId).select('+smsSecret');
    if (!user) return res.status(404).json({ message: 'Utilisateur non trouvé' });
    user.waveNumber = waveNumber;
    if (!user.smsSecret) user.smsSecret = crypto.randomBytes(16).toString('hex');
    await user.save();
    res.json({
      success: true,
      waveNumber: user.waveNumber,
      smsSecret: user.smsSecret,
      webhookUrl: `${BACKEND_URL}/api/payment/notif-wave`
    });
  } catch (e) { res.status(500).json({ message: 'Erreur', error: e.message }); }
});

app.post('/api/payment/wave/initiate', async (req, res) => {
  try {
    let { userId, productId, customerPhone, zoneId: bodyZoneId } = req.body;
    if (!userId && bodyZoneId) { try { const z = await Zone.findById(bodyZoneId); if (z) userId = z.userId || z.ownerId || z.owner; } catch (e) {} }
    if (!userId && productId) { try { const p = await Product.findById(productId); if (p) userId = p.userId; } catch (e) {} }
    if (!userId || !productId || !customerPhone) return res.status(400).json({ message: 'Tous les champs sont requis' });
    const product = await Product.findOne({ _id: productId, userId });
    if (!product) return res.status(404).json({ message: 'Forfait non trouvé' });
    if (product.zoneId && bodyZoneId && String(product.zoneId) !== String(bodyZoneId)) return res.status(400).json({ message: 'Ce forfait n appartient pas à cette zone' });
    const zoneId = product.zoneId || bodyZoneId;
    if (!zoneId) return res.status(400).json({ message: 'Aucune zone associée' });
    const ticketDispo = await Ticket.countDocuments({ zoneId, profileId: productId, etat: 'disponible' });
    if (ticketDispo === 0) return res.status(400).json({ message: 'Plus de tickets disponibles' });
    const seller = await User.findById(userId);
    if (!seller || !seller.waveNumber) return res.status(400).json({ message: 'Ce vendeur n a pas encore configuré son numéro Wave' });

    const depuis = new Date(Date.now() - 2 * 60 * 60 * 1000);
    const enAttente = await Order.find({ userId, status: 'pending', 'meta.method': 'wave_notif', createdAt: { $gte: depuis } }).select('amount');
    const pris = new Set(enAttente.map(o => o.amount));
    let code = null;
    for (let i = 1; i <= 99; i++) {
      const candidat = product.price + i;
      if (!pris.has(candidat)) { code = i; break; }
    }
    if (code === null) return res.status(503).json({ message: 'Trop de commandes en attente, réessayez dans quelques minutes' });

    const amountToPay = product.price + code;
    const order = new Order({
      userId, zoneId, productId, customerPhone,
      amount: amountToPay, status: 'pending',
      transactionId: `WAV-${Date.now()}-${Math.floor(Math.random() * 10000)}`,
      meta: { method: 'wave_notif', baseAmount: product.price, code }
    });
    await order.save();
    return res.json({ success: true, orderId: order._id, amountToPay, baseAmount: product.price, receiverNumber: seller.waveNumber });
  } catch (error) {
    console.error('Erreur Wave initiate:', error.message);
    return res.status(500).json({ success: false, message: 'Erreur initiation Wave', error: error.message });
  }
});

app.post('/api/payment/notif-wave', async (req, res) => {
  try {
    const secret = req.headers['x-sms-secret'] || '';
    if (!secret) return res.status(403).json({ message: 'Secret manquant' });
    const seller = await User.findOne({ smsSecret: secret }).select('+smsSecret');
    if (!seller) return res.status(403).json({ message: 'Secret invalide' });

    const title = (req.body.title || '').toString();
    const message = (req.body.message || req.body.text || req.body.body || '').toString();
    const texte = (title + ' ' + message).trim();
    console.log('NOTIF WAVE vendeur:', seller.email, '|', texte);

    const bas = texte.toLowerCase();
    const sortant = /(envoy|paye|payé|paiement|retrait|achat)/.test(bas);
    const entrant = /(recu|reçu|depot|dépôt|transfert recu|transfert reçu|credite|crédité)/.test(bas);
    if (sortant && !entrant) return res.json({ ok: true, ignore: 'sortant' });

    let amount = null;
    let m = texte.match(/(?:recu|reçu|depot|dépôt|transfert)[^0-9]{0,30}([\d][\d\s.]*)\s*(?:FCFA|F\b)/i);
    if (!m) m = texte.match(/([\d][\d\s.]*)\s*(?:FCFA|F\b)/i);
    if (m) amount = parseInt(m[1].replace(/[\s.]/g, ''), 10);
    if (!amount) return res.json({ ok: true, ignore: 'montant introuvable', texte });

    const depuis = new Date(Date.now() - 2 * 60 * 60 * 1000);
    const order = await Order.findOne({
      userId: seller._id,
      status: 'pending', amount,
      'meta.method': 'wave_notif',
      createdAt: { $gte: depuis }
    }).sort({ createdAt: 1 });
    if (!order) {
      console.log('Notif Wave sans commande correspondante:', seller.email, amount);
      return res.json({ ok: true, ignore: 'aucune commande pour ce montant', amount });
    }
    order.meta = { ...order.meta, notifText: texte };
    await order.save();
    const confirmed = await confirmerCommande(order);
    console.log('Commande Wave confirmee:', order._id, amount);
    return res.json({ success: true, orderId: order._id, status: confirmed ? confirmed.status : 'failed' });
  } catch (error) {
    console.error('Erreur notif Wave:', error.message);
    return res.status(500).json({ message: 'Erreur notif Wave', error: error.message });
  }
});


app.get('/api/admin/commissions/stats', requireAdmin, async (req, res) => {
  try {
    const withdrawals = await Withdrawal.find({ status: 'completed' }).sort({ createdAt: -1 }).populate('userId', 'name email phone');
    const subOrders = await Order.find({ status: 'paid', 'meta.type': 'subscription' });
    const adminWithdrawals = await Withdrawal.find({ userId: null, status: 'completed' });
    const totalCommission = subOrders.reduce((s, o) => s + o.amount, 0) - adminWithdrawals.reduce((s, w) => s + w.amount, 0);
    const totalWithdrawn = adminWithdrawals.reduce((s, w) => s + w.amount, 0);
    res.json({ totalCommission, totalWithdrawn, totalFees: 0, totalRetraits: withdrawals.length, withdrawals: withdrawals.slice(0, 50) });
  } catch (e) { res.status(500).json({ message: 'Erreur', error: e.message }); }
});

app.get('/api/admin/withdrawals/recent', requireAdmin, async (req, res) => {
  try {
    const withdrawals = await Withdrawal.find({ status: 'completed' }).sort({ createdAt: -1 }).limit(30).populate('userId', 'name email phone');
    res.json({ withdrawals });
  } catch (e) { res.status(500).json({ message: 'Erreur', error: e.message }); }
});

app.post('/api/admin/withdraw-commission', requireAdmin, async (req, res) => {
  try {
    const { amount, phone, method } = req.body;
    const subOrders = await Order.find({ status: 'paid', 'meta.type': 'subscription' });
    const adminWithdrawals = await Withdrawal.find({ userId: null, status: 'completed' });
    const totalCommission = subOrders.reduce((s, o) => s + o.amount, 0) - adminWithdrawals.reduce((s, w) => s + w.amount, 0);
    if (!amount || amount < 1000) return res.status(400).json({ success: false, message: 'Minimum 1000 FCFA' });
    if (amount > totalCommission) return res.status(400).json({ success: false, message: `Solde insuffisant. Disponible : ${totalCommission} FCFA` });
    if (!phone || phone.length < 8) return res.status(400).json({ success: false, message: 'Numéro valide requis' });
    const adminWithdrawal = new Withdrawal({ userId: null, amount, feeAmount: 0, commissionAmount: -amount, netAmount: amount, phone, method: method || 'airtelmoney', status: 'completed', transactionId: `ADMIN-${Date.now()}-${Math.floor(Math.random() * 10000)}`, completedAt: new Date() });
    await adminWithdrawal.save();
    res.json({ success: true, message: `Retrait de ${amount} FCFA vers ${phone}`, transactionId: adminWithdrawal.transactionId, remainingCommission: totalCommission - amount });
  } catch (e) { res.status(500).json({ success: false, message: 'Erreur serveur', error: e.message }); }
});

app.get('/api/admin/users', requireAdmin, async (req, res) => {
  try {
    const users = await User.find().select('-password -smsSecret').sort({ createdAt: -1 }).lean();
    res.json(users.map(u => ({
      ...u,
      lat: u.gpsLat || null,
      lng: u.gpsLng || null,
      zone: u.hotspotName || '-',
      status: u.isActive === false ? 'inactif' : 'actif'
    })));
  } catch (e) { res.status(500).json({ message: 'Erreur', error: e.message }); }
});

app.get('/api/admin/sales', requireAdmin, async (req, res) => {
  try {
    const orders = await Order.find().sort({ createdAt: -1 }).limit(200)
      .populate('userId', 'name email phone')
      .populate('productId', 'name')
      .populate('zoneId', 'nom name')
      .lean();
    res.json(orders.map(o => ({
      _id: o._id,
      createdAt: o.createdAt,
      amount: o.amount || 0,
      status: o.status,
      sellerName: (o.userId && o.userId.name) || '-',
      zone: (o.zoneId && (o.zoneId.nom || o.zoneId.name)) || '-',
      plan: (o.meta && o.meta.type === 'subscription') ? 'Abonnement ' + o.meta.plan : ((o.productId && o.productId.name) || 'Ticket'),
      method: o.customerPhone || '-'
    })));
  } catch (e) { res.status(500).json({ message: 'Erreur', error: e.message }); }
});

app.get('/api/admin/errors', requireAdmin, async (req, res) => {
  try {
    const orders = await Order.find({ status: 'failed' }).sort({ createdAt: -1 }).limit(50)
      .populate('userId', 'name email').lean();
    res.json(orders.map(o => ({
      _id: o._id,
      createdAt: o.createdAt,
      type: 'Paiement échoué',
      message: `Montant ${o.amount} F - Client ${o.customerPhone || '-'}`,
      user: (o.userId && o.userId.name) || '-'
    })));
  } catch (e) { res.status(500).json({ message: 'Erreur', error: e.message }); }
});

app.listen(PORT, () => {
  console.log(`AutoTicket sur http://localhost:${PORT}`);
});